import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import gsap from 'gsap';
import type {
  AESARadarParams,
  BirdBlip,
  EOIRCameraParams,
  MapLayerType,
  RFJammerParams,
  RFSensorParams,
  SensorFusionParams,
  SimulationTelemetry,
  StationCoords,
  SubsystemId,
  SwarmConfig,
  SwarmSummaryTelemetry,
} from '../types/cuas';
import {
  CARDINAL_DIRECTION_META,
  METERS_PER_UNIT,
  UNITS_PER_METER,
  azimuthToXZ,
  computeAESARadarPhysics,
  computeEOIRPhysics,
  computeRFJammerPhysics,
  computeRFSensorPhysics,
  computeSensorFusionCue,
  computeSensorFusionPhysics,
  computeSwarmSummary,
  getAESARadarDomeMetrics,
  getEOIRMetrics,
  getRFJammerMetrics,
  getRFSensorDomeMetrics,
  getSwarmDroneTargetPosU,
  normalizeAngleDeg,
  xzToAzimuthDeg,
  type SwarmDroneEvalInput,
} from '../utils/physics';
import {
  buildAESARadarModel,
  buildBirdModel,
  buildEOIRCameraModel,
  buildPilotStationModel,
  buildRFJammerModel,
  buildRFSensorModel,
  buildSafeZonePadModel,
  buildSwarmFollowerUAVModel,
  buildUAVModel,
  createAESAPanelTexture,
  createBuildingFacadeTexture,
  createConeOfSilenceRimGeometry,
  createContactShadowTexture,
  createCoverageDomeGeometry,
  createOpticalFrustumGeometry,
  createTacticalFallbackTerrainTexture,
  type AESARadarModelRig,
  type BirdModelRig,
  type EOIRCameraModelRig,
  type RFJammerModelRig,
  type RFSensorModelRig,
  type SwarmFollowerUAVRig,
  type UAVModelRig,
} from './models3d';

export interface SceneConfigState {
  subsystem: SubsystemId;
  urbanMode: boolean;
  coords: StationCoords;
  mapLayer: MapLayerType;
  customUavRelMeters: { x: number; z: number } | null;
  rfSensor: RFSensorParams;
  aesaRadar: AESARadarParams;
  eoIr: EOIRCameraParams;
  rfJammer: RFJammerParams;
  sensorFusion: SensorFusionParams;
  swarm: SwarmConfig;
}

const MAX_SWARM_FOLLOWERS = 11;

interface SwarmAgent {
  rig: SwarmFollowerUAVRig;
  dropLine: THREE.Line;
  groundRing: THREE.Mesh;
  trackBeam: THREE.Mesh;
  trackRing: THREE.Mesh;
  queueRing: THREE.Mesh;
  jamBeamLine: THREE.Line;
  dfLine: THREE.Line;
  posU: THREE.Vector3;
  prevPosU: THREE.Vector3;
  takeoverPct: number;
  driftSeed: number;
  jamOverride: boolean;
}

interface BirdAgent {
  rig: BirdModelRig;
  orbitRadiusU: number;
  baseAltU: number;
  angle: number;
  angularSpeed: number;
  flapOffset: number;
  rcsM2: number;
}

const GROUND_SIZE_UNITS = 360; // 360 * 15m = 5400m x 5400m tactical terrain

const DEFAULT_CAMERA_POS = new THREE.Vector3(68, 52, 78);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 5, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function latLngToTileXY(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const xFloat = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { xFloat, yFloat, tx: Math.floor(xFloat), ty: Math.floor(yFloat) };
}

function getTileUrl(layer: MapLayerType, z: number, x: number, y: number): string {
  if (layer === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  }
  if (layer === 'street') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
}

export class SceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private envTexture: THREE.Texture | null = null;

  private config: SceneConfigState;
  private onTelemetry: (telemetry: SimulationTelemetry) => void;

  // Frame loop control
  private disposed = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private lastTelemetryEmitMs = 0;
  private tileLoadVersion = 0;

  // Ground & terrain
  private groundMesh!: THREE.Mesh;
  private groundMat!: THREE.MeshStandardMaterial;
  private fallbackTerrainTex!: THREE.CanvasTexture;
  private currentMapTexture: THREE.Texture | null = null;
  private facadeTexture!: THREE.CanvasTexture;
  private aesaPanelTexture!: THREE.CanvasTexture;
  private contactShadowTex!: THREE.CanvasTexture;

  // Urban 3D Buildings & LOS Raycasting
  private urbanGroup = new THREE.Group();
  private buildingColliders: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private nlosRayLine!: THREE.Line;
  private nlosHitMarker!: THREE.Mesh;

  // Equipment 3D Rigs
  private rfSensorRig!: RFSensorModelRig;
  private aesaRadarRig!: AESARadarModelRig;
  private eoIrRig!: EOIRCameraModelRig;
  private rfJammerRig!: RFJammerModelRig;
  private pilotStationGroup!: THREE.Group;
  private safeZonePadGroup!: THREE.Group;

  // Coverage Domes / Beams (GSAP animated)
  private rfDomeGroup = new THREE.Group();
  private rfDomeMesh!: THREE.Mesh;
  private rfDomeWire!: THREE.Mesh;
  private rfConeRim!: THREE.Line;
  private rfDomeKey = '';

  private aesaDomeGroup = new THREE.Group();
  private aesaDomeMesh!: THREE.Mesh;
  private aesaDomeWire!: THREE.Mesh;
  private aesaConeRim!: THREE.Line;
  private aesaDomeKey = '';
  private pencilBeams: THREE.Mesh[] = [];
  private trackingBeamMesh!: THREE.Mesh;
  private trackingLockRing!: THREE.Mesh;

  // EO/IR Optical FOV Frustum + Laser Rangefinder (LRF) Beam
  private eoIrFrustumPivot = new THREE.Group();
  private eoIrFrustumFill!: THREE.Mesh;
  private eoIrFrustumEdges!: THREE.LineSegments;
  private eoIrLrfLine!: THREE.Line;

  private jammerDomeGroup = new THREE.Group();
  private jammerOmniMesh!: THREE.Mesh;
  private jammerOmniWire!: THREE.Mesh;
  private jammerDirBeamPivot = new THREE.Group();
  private jammerDirConeMesh!: THREE.Mesh;
  private jammerDirWireMesh!: THREE.Mesh;
  private jammerWaveRings: THREE.Mesh[] = [];

  // Diagnostic & Tactical Lines
  private dfBearingLine!: THREE.Line;
  private pilotLinkLine!: THREE.Line;
  private remoteIdPilotLine!: THREE.Line;
  private remoteIdPilotRing!: THREE.Mesh;
  private fusionCueHandoffLine!: THREE.Line;
  private fusionTrackRing!: THREE.Mesh;
  private cyberCommandLine!: THREE.Line;
  private spoofGuideLine!: THREE.Line;

  // Actors: UAV, Swarm Pool & Clutter Birds
  private uavRig!: UAVModelRig;
  private uavDropLine!: THREE.Line;
  private uavGroundRing!: THREE.Mesh;
  private autonomousPathLine!: THREE.Line;
  private leadQueueRing!: THREE.Mesh;
  private leadJamBeamLine!: THREE.Line;
  private swarmGroup = new THREE.Group();
  private swarmAgents: SwarmAgent[] = [];
  private activeJamSwarmIdx = 0;
  private birdAgents: BirdAgent[] = [];
  private birdsGroup = new THREE.Group();

  // Dynamic UAV & Gimbal Kinematics State
  private uavOrbitAngleRad = 0.65;
  private uavPosU = new THREE.Vector3(24, 6, -18);
  private uavPrevPosU = new THREE.Vector3(24, 6, -18);
  private jammerUavOverride = false;
  private jammerCurrentAimAzDeg = 35;
  private jammerCurrentAimElevDeg = 12;
  private eoIrCurrentAzDeg = 35;
  private eoIrCurrentElevDeg = 14;
  private takeoverProgressPct = 0;
  private attiDriftSeed = 0;

  // Pre-allocated math scratch objects (zero GC in render loop)
  private readonly _originV = new THREE.Vector3();
  private readonly _targetV = new THREE.Vector3();
  private readonly _dirV = new THREE.Vector3();
  private readonly _upV = new THREE.Vector3(0, 1, 0);
  private readonly _quat = new THREE.Quaternion();
  private readonly _midV = new THREE.Vector3();

  // Bound event listeners
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;
  private boundControlsStart: () => void;

  constructor(
    container: HTMLElement,
    initialConfig: SceneConfigState,
    onTelemetry: (telemetry: SimulationTelemetry) => void
  ) {
    this.container = container;
    this.config = initialConfig;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareWebGL();

    // 1. Renderer setup with software WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060b14);
    this.scene.fog = new THREE.FogExp2(0x060b14, 0.00075);

    // Studio environment map for crisp metallic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Camera & OrbitControls
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 4500);
    this.camera.position.copy(DEFAULT_CAMERA_POS);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 850;
    this.controls.zoomSpeed = 1.4;
    this.controls.target.copy(DEFAULT_CAMERA_TARGET);
    this.controls.update();

    // 4. Balanced 3-Point Tactical Lighting Rig
    this.setupLighting();

    // 5. Procedural Textures & World Assembly
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.fallbackTerrainTex = createTacticalFallbackTerrainTexture(maxAniso);
    this.aesaPanelTexture = createAESAPanelTexture(maxAniso);
    this.facadeTexture = createBuildingFacadeTexture(maxAniso);
    this.contactShadowTex = createContactShadowTexture();

    this.setupGroundAndPolarGrid();
    this.setupUrbanBuildings();
    this.setupEquipmentModels();
    this.setupCoverageDomesAndBeams();
    this.setupUAVAndBirds();
    this.setupDiagnosticLines();

    // Apply initial config state & kick off tile texture fetch
    this.applyConfig(initialConfig, true);
    this.loadTerrainMapTexture(initialConfig.coords, initialConfig.mapLayer);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event bindings
    this.boundResize = this.handleResize.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.boundContextRestored = () => {
      if (!this.disposed) this.startLoop();
    };
    this.boundControlsStart = () => {
      gsap.killTweensOf(this.camera.position);
      gsap.killTweensOf(this.controls.target);
    };

    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored, false);
    this.controls.addEventListener('start', this.boundControlsStart);

    // Start render loop
    this.lastTimeMs = performance.now();
    this.startLoop();
  }

  private setupLighting() {
    // Cool night-sky HemisphereLight fill
    const hemi = new THREE.HemisphereLight(0x6495c4, 0x0b1220, 0.78);
    this.scene.add(hemi);

    // Warm tactical directional Key Light
    const key = new THREE.DirectionalLight(0xfff1dc, 1.45);
    key.position.set(55, 85, 42);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 10;
      key.shadow.camera.far = 260;
      const d = 95;
      key.shadow.camera.left = -d;
      key.shadow.camera.right = d;
      key.shadow.camera.top = d;
      key.shadow.camera.bottom = -d;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    // Cool cyan Rim Light for crisp silhouette separation
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rim.position.set(-60, 35, -55);
    this.scene.add(rim);
  }

  private setupGroundAndPolarGrid() {
    const geo = new THREE.PlaneGeometry(GROUND_SIZE_UNITS, GROUND_SIZE_UNITS);
    geo.rotateX(-Math.PI / 2);
    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.fallbackTerrainTex,
      roughness: 0.92,
      metalness: 0.08,
    });
    this.groundMesh = new THREE.Mesh(geo, this.groundMat);
    this.groundMesh.position.y = 0;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    // Tactical Polar Range Rings (250m, 500m, 1000m, 1500m, 2000m)
    const polarGroup = new THREE.Group();
    polarGroup.position.y = 0.05;

    const ringMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
    });
    const majorRingMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
    });

    const ringMeters = [250, 500, 1000, 1500, 2000];
    for (const rM of ringMeters) {
      const rU = rM * UNITS_PER_METER;
      const pts: THREE.Vector3[] = [];
      const segs = 96;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rU, 0, Math.sin(a) * rU));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        rM === 1000 || rM === 2000 ? majorRingMat : ringMat
      );
      polarGroup.add(line);
    }

    // Azimuth Spokes every 30°
    const maxR = 2000 * UNITS_PER_METER;
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = THREE.MathUtils.degToRad(deg);
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.sin(rad) * maxR, 0, -Math.cos(rad) * maxR),
      ];
      const spoke = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        deg % 90 === 0 ? majorRingMat : ringMat
      );
      polarGroup.add(spoke);
    }

    // Grounded Contact Shadow beneath station
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 8.5),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.03;
    this.scene.add(shadowPlane);

    this.scene.add(polarGroup);
  }

  private setupUrbanBuildings() {
    this.urbanGroup.visible = false;
    this.scene.add(this.urbanGroup);

    const bldgMat = new THREE.MeshStandardMaterial({
      map: this.facadeTexture,
      color: 0x3b4d66,
      roughness: 0.78,
      metalness: 0.22,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.25,
    });
    const hvacMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.55,
    });

    // Deterministic urban layout surrounding the C-UAS station (keeping central 14-unit courtyard clear)
    // Placed strategically across multiple rings so UAV orbit paths pass behind towers for clear LOS/NLOS testing!
    const seeds = [
      // Inner tactical urban blocks (distance 16..34 units = 240m..510m)
      { az: 18, dist: 21, w: 6.5, d: 5.5, h: 9.8 },
      { az: 52, dist: 24, w: 5.2, d: 6.8, h: 11.5 },
      { az: 96, dist: 20, w: 7.4, d: 5.2, h: 12.2 },
      { az: 138, dist: 25, w: 6.2, d: 6.4, h: 10.6 },
      { az: 182, dist: 22, w: 7.0, d: 5.0, h: 11.8 },
      { az: 226, dist: 26, w: 5.8, d: 6.5, h: 10.2 },
      { az: 274, dist: 21, w: 6.8, d: 5.8, h: 12.6 },
      { az: 318, dist: 24, w: 5.5, d: 6.0, h: 9.4 },
      // Mid-ring urban towers (distance 36..62 units = 540m..930m)
      { az: 8, dist: 42, w: 8.5, d: 7.2, h: 14.5 },
      { az: 36, dist: 48, w: 7.0, d: 8.2, h: 11.0 },
      { az: 68, dist: 40, w: 9.2, d: 6.5, h: 15.2 },
      { az: 110, dist: 46, w: 7.8, d: 7.5, h: 12.8 },
      { az: 150, dist: 41, w: 8.2, d: 6.8, h: 13.5 },
      { az: 196, dist: 49, w: 7.5, d: 8.5, h: 11.4 },
      { az: 242, dist: 43, w: 9.0, d: 7.0, h: 14.8 },
      { az: 290, dist: 47, w: 7.2, d: 7.8, h: 12.2 },
      { az: 336, dist: 44, w: 8.0, d: 6.6, h: 13.8 },
      // Outer high-rise skyline blocks (distance 64..98 units)
      { az: 22, dist: 72, w: 10, d: 9, h: 16.0 },
      { az: 62, dist: 78, w: 11, d: 8, h: 12.5 },
      { az: 104, dist: 70, w: 9.5, d: 10, h: 17.0 },
      { az: 144, dist: 82, w: 10.5, d: 8.5, h: 13.2 },
      { az: 186, dist: 74, w: 11.5, d: 9, h: 15.5 },
      { az: 224, dist: 80, w: 9, d: 10.5, h: 14.0 },
      { az: 266, dist: 72, w: 10.5, d: 9.5, h: 16.5 },
      { az: 308, dist: 78, w: 11, d: 8, h: 13.8 },
      { az: 348, dist: 75, w: 9.5, d: 9.5, h: 14.8 },
      // Smaller filler low-rise buildings
      { az: 34, dist: 31, w: 4.8, d: 4.5, h: 5.5 },
      { az: 80, dist: 33, w: 5.0, d: 4.2, h: 6.2 },
      { az: 124, dist: 30, w: 4.5, d: 5.2, h: 5.8 },
      { az: 166, dist: 34, w: 5.4, d: 4.6, h: 6.8 },
      { az: 210, dist: 31, w: 4.6, d: 5.0, h: 5.2 },
      { az: 256, dist: 33, w: 5.2, d: 4.4, h: 6.5 },
      { az: 302, dist: 31, w: 4.8, d: 4.8, h: 5.9 },
      { az: 346, dist: 32, w: 5.0, d: 4.6, h: 6.4 },
    ];

    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const pos = azimuthToXZ(s.az, s.dist);

      // Pivot at bottom-center (y = 0) so GSAP scale.y animates cleanly out of the ground
      const bldgGroup = new THREE.Group();
      bldgGroup.position.set(pos.x, 0, pos.z);
      bldgGroup.rotation.y = (i % 5) * 0.25;

      const bodyGeo = new THREE.BoxGeometry(s.w, s.h, s.d);
      bodyGeo.translate(0, s.h / 2, 0);
      const bodyMesh = new THREE.Mesh(bodyGeo, [
        bldgMat,
        bldgMat,
        roofMat,
        roofMat,
        bldgMat,
        bldgMat,
      ]);
      bodyMesh.castShadow = !this.isSoftwareGl;
      bodyMesh.receiveShadow = !this.isSoftwareGl;
      bldgGroup.add(bodyMesh);
      this.buildingColliders.push(bodyMesh);

      // Rooftop parapet / HVAC unit detail
      const hvac = new THREE.Mesh(
        new THREE.BoxGeometry(s.w * 0.42, 0.7, s.d * 0.38),
        hvacMat
      );
      hvac.position.set(s.w * 0.14, s.h + 0.35, -s.d * 0.12);
      bldgGroup.add(hvac);

      // Tall tower warning mast
      if (s.h > 11) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.8, 6), hvacMat);
        mast.position.set(-s.w * 0.22, s.h + 0.9, s.d * 0.18);
        bldgGroup.add(mast);
      }

      this.urbanGroup.add(bldgGroup);
    }
  }

  private setupEquipmentModels() {
    this.rfSensorRig = buildRFSensorModel();
    this.scene.add(this.rfSensorRig.group);

    this.aesaRadarRig = buildAESARadarModel(this.aesaPanelTexture);
    this.scene.add(this.aesaRadarRig.group);

    this.eoIrRig = buildEOIRCameraModel();
    this.scene.add(this.eoIrRig.group);

    this.rfJammerRig = buildRFJammerModel();
    this.scene.add(this.rfJammerRig.group);

    this.pilotStationGroup = buildPilotStationModel();
    this.scene.add(this.pilotStationGroup);

    this.safeZonePadGroup = buildSafeZonePadModel(this.renderer.capabilities.getMaxAnisotropy());
    this.safeZonePadGroup.visible = false;
    this.scene.add(this.safeZonePadGroup);
  }

  private setupCoverageDomesAndBeams() {
    /* ----- 1. RF Sensor Dome (Cyan) ----- */
    const rfMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.16,
      roughness: 0.25,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rfWireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const rfRimMat = new THREE.LineBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.9,
    });

    const initialRfGeo = createCoverageDomeGeometry(24, 360, 0.8);
    this.rfDomeMesh = new THREE.Mesh(initialRfGeo, rfMat);
    this.rfDomeMesh.renderOrder = 2;
    this.rfDomeWire = new THREE.Mesh(initialRfGeo, rfWireMat);
    this.rfDomeWire.renderOrder = 3;
    this.rfConeRim = new THREE.Line(createConeOfSilenceRimGeometry(24, 0.8), rfRimMat);
    this.rfConeRim.visible = false;
    this.rfConeRim.renderOrder = 4;

    this.rfDomeGroup.add(this.rfDomeMesh, this.rfDomeWire, this.rfConeRim);
    this.rfDomeGroup.position.y = 0.06;
    this.scene.add(this.rfDomeGroup);

    /* ----- 2. AESA Radar Dome (Emerald) + Electronic Pencil Beams + Tracking Beam ----- */
    const aesaMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0.14,
      roughness: 0.3,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const aesaWireMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      wireframe: true,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const aesaRimMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    });

    const initialAesaGeo = createCoverageDomeGeometry(32, 120, 1.0, true);
    this.aesaDomeMesh = new THREE.Mesh(initialAesaGeo, aesaMat);
    this.aesaDomeMesh.renderOrder = 2;
    this.aesaDomeWire = new THREE.Mesh(initialAesaGeo, aesaWireMat);
    this.aesaDomeWire.renderOrder = 3;
    this.aesaConeRim = new THREE.Line(createConeOfSilenceRimGeometry(32, 1.0, 120), aesaRimMat);
    this.aesaConeRim.visible = true;
    this.aesaConeRim.renderOrder = 4;

    this.aesaDomeGroup.add(this.aesaDomeMesh, this.aesaDomeWire, this.aesaConeRim);
    this.aesaDomeGroup.position.y = 0.06;
    this.scene.add(this.aesaDomeGroup);

    // 3 High-speed electronic scanning Pencil Beams (unit length cone originating at radar apex)
    const pencilGeo = new THREE.ConeGeometry(0.055, 1, 12, 1, true);
    pencilGeo.translate(0, -0.5, 0);
    pencilGeo.rotateX(-Math.PI / 2); // Apex at origin, extends along +Z (so lookAt aligns beam!)
    const pencilMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 3; i++) {
      const beam = new THREE.Mesh(pencilGeo, pencilMat.clone());
      beam.position.set(0, 3.6, 0);
      beam.renderOrder = 5;
      this.scene.add(beam);
      this.pencilBeams.push(beam);
    }

    // Red AESA Tracking Lock Beam
    const trackGeo = new THREE.CylinderGeometry(0.08, 0.32, 1, 10, 1, true);
    trackGeo.translate(0, 0.5, 0);
    trackGeo.rotateX(Math.PI / 2); // Extends along +Z from origin
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trackingBeamMesh = new THREE.Mesh(trackGeo, trackMat);
    this.trackingBeamMesh.position.set(0, 3.6, 0);
    this.trackingBeamMesh.visible = false;
    this.trackingBeamMesh.renderOrder = 6;
    this.scene.add(this.trackingBeamMesh);

    // Tactical red target lock reticle ring around UAV
    const lockGeo = new THREE.RingGeometry(1.5, 1.85, 24);
    const lockMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.trackingLockRing = new THREE.Mesh(lockGeo, lockMat);
    this.trackingLockRing.visible = false;
    this.trackingLockRing.renderOrder = 7;
    this.scene.add(this.trackingLockRing);

    /* ----- 3. RF Jammer Omni Dome & Directional Cone Lobe (Amber/Red) ----- */
    const jamOmniGeo = createCoverageDomeGeometry(14, 360, 0.72);
    const jamOmniMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const jamOmniWireMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      wireframe: true,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    this.jammerOmniMesh = new THREE.Mesh(jamOmniGeo, jamOmniMat);
    this.jammerOmniWire = new THREE.Mesh(jamOmniGeo, jamOmniWireMat);
    this.jammerDomeGroup.add(this.jammerOmniMesh, this.jammerOmniWire);
    this.jammerDomeGroup.position.y = 0.06;
    this.scene.add(this.jammerDomeGroup);

    // Directional RF Jammer Cone (origin at Pan-Tilt head y = 3.83, extends along -Z like gun barrel)
    const dirConeGeo = new THREE.ConeGeometry(Math.tan(THREE.MathUtils.degToRad(22)), 1, 28, 6, true);
    dirConeGeo.translate(0, -0.5, 0);
    dirConeGeo.rotateX(Math.PI / 2); // Apex at origin, opens toward -Z!
    const dirConeMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dirWireMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    this.jammerDirConeMesh = new THREE.Mesh(dirConeGeo, dirConeMat);
    this.jammerDirWireMesh = new THREE.Mesh(dirConeGeo, dirWireMat);
    this.jammerDirBeamPivot.add(this.jammerDirConeMesh, this.jammerDirWireMesh);

    // Propagating electromagnetic pulse rings inside directional jammer beam
    for (let i = 0; i < 4; i++) {
      const rMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.035, 8, 28),
        new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      this.jammerDirBeamPivot.add(rMesh);
      this.jammerWaveRings.push(rMesh);
    }

    this.jammerDirBeamPivot.position.set(0, 3.83, 0);
    this.scene.add(this.jammerDirBeamPivot);

    /* ----- 4. EO/IR Camera Optical FOV Pyramid Frustum + LRF Laser Beam ----- */
    const { fillGeo, edgesGeo } = createOpticalFrustumGeometry();
    const frustumFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const frustumEdgeMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.65,
    });

    this.eoIrFrustumFill = new THREE.Mesh(fillGeo, frustumFillMat);
    this.eoIrFrustumFill.renderOrder = 4;
    this.eoIrFrustumEdges = new THREE.LineSegments(edgesGeo, frustumEdgeMat);
    this.eoIrFrustumEdges.renderOrder = 5;

    this.eoIrFrustumPivot.add(this.eoIrFrustumFill, this.eoIrFrustumEdges);
    this.eoIrFrustumPivot.position.set(0, 4.5, 0);
    this.eoIrFrustumPivot.visible = false;
    this.scene.add(this.eoIrFrustumPivot);

    this.eoIrLrfLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.9 })
    );
    this.eoIrLrfLine.visible = false;
    this.scene.add(this.eoIrLrfLine);

    /* ----- 5. Sensor Fusion Slew-to-Cue Handoff Bus + Fused Track Reticle ----- */
    this.fusionCueHandoffLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]),
      new THREE.LineBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.fusionCueHandoffLine.visible = false;
    this.fusionCueHandoffLine.renderOrder = 8;
    this.scene.add(this.fusionCueHandoffLine);

    this.fusionTrackRing = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.3, 4),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    this.fusionTrackRing.visible = false;
    this.fusionTrackRing.renderOrder = 8;
    this.scene.add(this.fusionTrackRing);
  }

  private setupUAVAndBirds() {
    this.uavRig = buildUAVModel();
    this.scene.add(this.uavRig.group);

    // Vertical altitude drop line & ground projection marker
    const dropGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 5, 0),
    ]);
    this.uavDropLine = new THREE.Line(
      dropGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    this.scene.add(this.uavDropLine);

    this.uavGroundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.05, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    this.uavGroundRing.rotation.x = -Math.PI / 2;
    this.uavGroundRing.position.y = 0.08;
    this.scene.add(this.uavGroundRing);

    // Pre-programmed 4-waypoint autonomous loop (dashed amber trajectory)
    const autoGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 6, -15),
      new THREE.Vector3(15, 6, 0),
      new THREE.Vector3(0, 6, 15),
      new THREE.Vector3(-15, 6, 0),
      new THREE.Vector3(0, 6, -15),
    ]);
    this.autonomousPathLine = new THREE.Line(
      autoGeo,
      new THREE.LineDashedMaterial({
        color: 0xf59e0b,
        dashSize: 1.6,
        gapSize: 1.0,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.autonomousPathLine.computeLineDistances();
    this.autonomousPathLine.visible = false;
    this.scene.add(this.autonomousPathLine);

    // Lead UAV Swarm Queue Reticle (amber diamond when AESA channels saturate) & Jammer Link
    const queueRingGeo = new THREE.RingGeometry(1.45, 1.85, 4);
    const queueRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.leadQueueRing = new THREE.Mesh(queueRingGeo, queueRingMat);
    this.leadQueueRing.visible = false;
    this.leadQueueRing.renderOrder = 7;
    this.scene.add(this.leadQueueRing);

    this.leadJamBeamLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 })
    );
    this.leadJamBeamLine.visible = false;
    this.scene.add(this.leadJamBeamLine);

    // Swarm Follower Pool (11 composite quadcopters + dedicated AESA tracking beams & queue reticles)
    this.scene.add(this.swarmGroup);
    const sTrackGeo = new THREE.CylinderGeometry(0.06, 0.24, 1, 8, 1, true);
    sTrackGeo.translate(0, 0.5, 0);
    sTrackGeo.rotateX(Math.PI / 2);
    const sTrackMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.54,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sLockRingGeo = new THREE.RingGeometry(1.25, 1.55, 20);
    const sLockRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    const sDropMat = new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.35 });
    const sGroundRingGeo = new THREE.RingGeometry(0.55, 0.85, 18);

    for (let i = 0; i < MAX_SWARM_FOLLOWERS; i++) {
      const rig = buildSwarmFollowerUAVModel();
      rig.group.visible = false;
      this.swarmGroup.add(rig.group);

      const dropLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 5, 0)]),
        sDropMat.clone()
      );
      dropLine.visible = false;
      this.swarmGroup.add(dropLine);

      const groundRing = new THREE.Mesh(
        sGroundRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      groundRing.rotation.x = -Math.PI / 2;
      groundRing.position.y = 0.08;
      groundRing.visible = false;
      this.swarmGroup.add(groundRing);

      const trackBeam = new THREE.Mesh(sTrackGeo, sTrackMat);
      trackBeam.position.set(0, 3.6, 0);
      trackBeam.visible = false;
      trackBeam.renderOrder = 6;
      this.swarmGroup.add(trackBeam);

      const trackRing = new THREE.Mesh(sLockRingGeo, sLockRingMat);
      trackRing.visible = false;
      trackRing.renderOrder = 7;
      this.swarmGroup.add(trackRing);

      const queueRing = new THREE.Mesh(queueRingGeo, queueRingMat);
      queueRing.visible = false;
      queueRing.renderOrder = 7;
      this.swarmGroup.add(queueRing);

      const jamBeamLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.82 })
      );
      jamBeamLine.visible = false;
      this.swarmGroup.add(jamBeamLine);

      const dfLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.82 })
      );
      dfLine.visible = false;
      this.swarmGroup.add(dfLine);

      this.swarmAgents.push({
        rig,
        dropLine,
        groundRing,
        trackBeam,
        trackRing,
        queueRing,
        jamBeamLine,
        dfLine,
        posU: new THREE.Vector3(20, 6, -20),
        prevPosU: new THREE.Vector3(20, 6, -20),
        takeoverPct: 0,
        driftSeed: (i + 1) * 1.37,
        jamOverride: false,
      });
    }

    // 5 Clutter Birds for AESA Radar comparison
    this.scene.add(this.birdsGroup);
    const birdConfigs = [
      { r: 18, alt: 4.5, a: 0.3, spd: 0.38, rcs: 0.004 },
      { r: 28, alt: 3.8, a: 1.9, spd: -0.29, rcs: 0.008 },
      { r: 36, alt: 6.2, a: 3.1, spd: 0.24, rcs: 0.006 },
      { r: 23, alt: 5.0, a: 4.6, spd: 0.33, rcs: 0.005 },
      { r: 44, alt: 7.1, a: 5.5, spd: -0.21, rcs: 0.01 },
    ];
    for (let i = 0; i < birdConfigs.length; i++) {
      const cfg = birdConfigs[i];
      const rig = buildBirdModel();
      this.birdsGroup.add(rig.group);
      this.birdAgents.push({
        rig,
        orbitRadiusU: cfg.r,
        baseAltU: cfg.alt,
        angle: cfg.a,
        angularSpeed: cfg.spd,
        flapOffset: i * 1.4,
        rcsM2: cfg.rcs,
      });
    }
  }

  private setupDiagnosticLines() {
    // DF Bearing Line (RF Sensor -> UAV)
    this.dfBearingLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.92 })
    );
    this.dfBearingLine.visible = false;
    this.scene.add(this.dfBearingLine);

    // Pilot Control Link Line (Pilot Station -> UAV)
    this.pilotLinkLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.85 })
    );
    this.pilotLinkLine.visible = false;
    this.scene.add(this.pilotLinkLine);

    // Remote ID Decoded Pilot Locator Line (RF Sensor -> Decoded Pilot GPS) & Ground Lock Ring
    this.remoteIdPilotLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9 })
    );
    this.remoteIdPilotLine.visible = false;
    this.scene.add(this.remoteIdPilotLine);

    this.remoteIdPilotRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.remoteIdPilotRing.rotation.x = -Math.PI / 2;
    this.remoteIdPilotRing.position.y = 0.12;
    this.remoteIdPilotRing.visible = false;
    this.scene.add(this.remoteIdPilotRing);

    // NLOS Occlusion Ray + Building Hit Marker
    this.nlosRayLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 })
    );
    this.nlosRayLine.visible = false;
    this.scene.add(this.nlosRayLine);

    this.nlosHitMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    this.nlosHitMarker.visible = false;
    this.scene.add(this.nlosHitMarker);

    // Cyber Takeover Command Link (Station -> Hijacked UAV)
    this.cyberCommandLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.95 })
    );
    this.cyberCommandLine.visible = false;
    this.scene.add(this.cyberCommandLine);

    // GNSS Spoofing Redirection Trajectory Line (UAV -> Safe Recovery Zone Pad)
    this.spoofGuideLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85 })
    );
    this.spoofGuideLine.visible = false;
    this.scene.add(this.spoofGuideLine);
  }

  /* ==========================================================================
   * PUBLIC API CALLED BY REACT COMMAND CENTER
   * ========================================================================== */

  public updateConfig(nextConfig: SceneConfigState) {
    const prev = this.config;
    const coordsChanged =
      prev.coords.lat !== nextConfig.coords.lat || prev.coords.lng !== nextConfig.coords.lng;
    const mapLayerChanged = prev.mapLayer !== nextConfig.mapLayer;
    const subsystemChanged = prev.subsystem !== nextConfig.subsystem;
    const customUavChanged =
      prev.customUavRelMeters?.x !== nextConfig.customUavRelMeters?.x ||
      prev.customUavRelMeters?.z !== nextConfig.customUavRelMeters?.z;

    if (customUavChanged && nextConfig.customUavRelMeters) {
      this.jammerUavOverride = false;
      this.takeoverProgressPct = 0;
    }

    const swarmToggledOn = !prev.swarm.enabled && nextConfig.swarm.enabled;
    const swarmFormationChanged =
      prev.swarm.formation !== nextConfig.swarm.formation ||
      prev.swarm.count !== nextConfig.swarm.count;

    this.config = nextConfig;
    this.applyConfig(nextConfig, subsystemChanged);

    if (swarmToggledOn || (nextConfig.swarm.enabled && swarmFormationChanged)) {
      this.seedSwarmFormationPositions();
    }
    if (!nextConfig.swarm.enabled || !nextConfig.rfJammer.txEnabled) {
      for (const a of this.swarmAgents) {
        a.jamOverride = false;
        a.takeoverPct = 0;
      }
    }

    if (coordsChanged || mapLayerChanged) {
      this.loadTerrainMapTexture(nextConfig.coords, nextConfig.mapLayer);
    }
  }

  private seedSwarmFormationPositions() {
    const cfg = this.config;
    const orbitM =
      cfg.subsystem === 'rf-sensor'
        ? cfg.rfSensor.uavOrbitDistanceM
        : cfg.subsystem === 'aesa-radar'
          ? cfg.aesaRadar.uavOrbitDistanceM
          : cfg.subsystem === 'eo-ir'
            ? cfg.eoIr.uavOrbitDistanceM
            : cfg.subsystem === 'sensor-fusion'
              ? cfg.sensorFusion.uavOrbitDistanceM
              : 430;
    const altM =
      cfg.subsystem === 'rf-sensor'
        ? cfg.rfSensor.uavAltitudeM
        : cfg.subsystem === 'aesa-radar'
          ? cfg.aesaRadar.uavAltitudeM
          : cfg.subsystem === 'eo-ir'
            ? cfg.eoIr.uavAltitudeM
            : cfg.subsystem === 'sensor-fusion'
              ? cfg.sensorFusion.uavAltitudeM
              : 95;
    const baseRadiusU = orbitM * UNITS_PER_METER;
    const baseAltU = altM * UNITS_PER_METER;

    for (let k = 0; k < this.swarmAgents.length; k++) {
      const target = getSwarmDroneTargetPosU(
        k + 1,
        cfg.swarm.count,
        cfg.swarm.formation,
        baseRadiusU,
        baseAltU,
        this.uavOrbitAngleRad,
        this.elapsedSec
      );
      this.swarmAgents[k].posU.set(target.x, target.y, target.z);
      this.swarmAgents[k].prevPosU.set(target.x, target.y, target.z);
      this.swarmAgents[k].jamOverride = false;
      this.swarmAgents[k].takeoverPct = 0;
    }
  }

  public resetCamera() {
    gsap.killTweensOf(this.camera.position);
    gsap.killTweensOf(this.controls.target);
    gsap.to(this.camera.position, {
      x: DEFAULT_CAMERA_POS.x,
      y: DEFAULT_CAMERA_POS.y,
      z: DEFAULT_CAMERA_POS.z,
      duration: 0.9,
      ease: 'power3.out',
    });
    gsap.to(this.controls.target, {
      x: DEFAULT_CAMERA_TARGET.x,
      y: DEFAULT_CAMERA_TARGET.y,
      z: DEFAULT_CAMERA_TARGET.z,
      duration: 0.9,
      ease: 'power3.out',
    });
  }

  public resetUAV() {
    this.jammerUavOverride = false;
    this.takeoverProgressPct = 0;
    this.uavOrbitAngleRad = 0.65;
    const orbitM =
      this.config.subsystem === 'rf-sensor'
        ? this.config.rfSensor.uavOrbitDistanceM
        : this.config.subsystem === 'aesa-radar'
          ? this.config.aesaRadar.uavOrbitDistanceM
          : this.config.subsystem === 'eo-ir'
            ? this.config.eoIr.uavOrbitDistanceM
            : this.config.subsystem === 'sensor-fusion'
              ? this.config.sensorFusion.uavOrbitDistanceM
              : 420;
    const altM =
      this.config.subsystem === 'rf-sensor'
        ? this.config.rfSensor.uavAltitudeM
        : this.config.subsystem === 'aesa-radar'
          ? this.config.aesaRadar.uavAltitudeM
          : this.config.subsystem === 'eo-ir'
            ? this.config.eoIr.uavAltitudeM
            : this.config.subsystem === 'sensor-fusion'
              ? this.config.sensorFusion.uavAltitudeM
              : 95;
    const rU = orbitM * UNITS_PER_METER;
    this.uavPosU.set(Math.sin(this.uavOrbitAngleRad) * rU, altM * UNITS_PER_METER, -Math.cos(this.uavOrbitAngleRad) * rU);
    this.uavPrevPosU.copy(this.uavPosU);
    this.seedSwarmFormationPositions();
  }

  /* ==========================================================================
   * APPLY CONFIG WITH SMOOTH GSAP 3D TRANSFORMATIONS
   * ========================================================================== */

  private applyConfig(cfg: SceneConfigState, immediate = false) {
    const dur = immediate ? 0.01 : 0.65;

    // 1. Toggle Equipment Visibility & Multi-Sensor Tactical Layout by Active Subsystem
    const isRF = cfg.subsystem === 'rf-sensor';
    const isAESA = cfg.subsystem === 'aesa-radar';
    const isEOIR = cfg.subsystem === 'eo-ir';
    const isJammer = cfg.subsystem === 'rf-jammer';
    const isFusion = cfg.subsystem === 'sensor-fusion';

    const showRF = isRF || (isFusion && cfg.sensorFusion.enableRF);
    const showAESA = isAESA || (isFusion && cfg.sensorFusion.enableRadar);
    const showEOIR = isEOIR || (isFusion && cfg.sensorFusion.enableEOIR);
    const showVols = !isFusion || cfg.sensorFusion.showCoverageVolumes;

    // In Sensor Fusion mode, deploy all 3 detection sensors on a co-located multi-sensor tactical pad
    const rfBasePos = isFusion ? { x: -5.2, z: -2.4 } : { x: 0, z: 0 };
    const eoirBasePos = isFusion ? { x: 5.2, z: -2.4 } : { x: 0, z: 0 };
    this.rfSensorRig.group.position.set(rfBasePos.x, 0, rfBasePos.z);
    this.rfDomeGroup.position.set(rfBasePos.x, 0.08, rfBasePos.z);
    this.eoIrRig.group.position.set(eoirBasePos.x, 0, eoirBasePos.z);
    this.eoIrFrustumPivot.position.set(eoirBasePos.x, 4.5, eoirBasePos.z);
    this.aesaRadarRig.group.position.set(0, 0, 0);
    this.aesaDomeGroup.position.set(0, 0.08, 0);

    this.rfSensorRig.group.visible = showRF;
    this.rfDomeGroup.visible = showRF && showVols;
    if (!showRF) {
      this.dfBearingLine.visible = false;
      this.remoteIdPilotLine.visible = false;
      this.remoteIdPilotRing.visible = false;
    }

    this.aesaRadarRig.group.visible = showAESA;
    this.aesaDomeGroup.visible = showAESA && showVols;
    this.birdsGroup.visible = showAESA && cfg.aesaRadar.enableBirds;
    for (const b of this.pencilBeams) b.visible = showAESA;
    if (!showAESA) {
      this.trackingBeamMesh.visible = false;
      this.trackingLockRing.visible = false;
    }

    this.eoIrRig.group.visible = showEOIR;
    this.eoIrFrustumPivot.visible = showEOIR;
    if (!showEOIR) this.eoIrLrfLine.visible = false;

    if (!isFusion) {
      this.fusionCueHandoffLine.visible = false;
      this.fusionTrackRing.visible = false;
    }

    const isSilentAutonomous = cfg.rfSensor.uavFlightMode === 'autonomous_silent';
    this.rfJammerRig.group.visible = isJammer;
    if (isJammer) {
      this.pilotStationGroup.visible = !isSilentAutonomous;
      this.pilotLinkLine.visible = !isSilentAutonomous;
    } else if (!showRF) {
      this.pilotStationGroup.visible = false;
      this.pilotLinkLine.visible = false;
    }
    this.jammerDomeGroup.visible = isJammer && cfg.rfJammer.antennaType === 'omni';
    this.jammerDirBeamPivot.visible = isJammer && cfg.rfJammer.antennaType === 'directional';

    const showSafeZone =
      isJammer &&
      ((cfg.rfJammer.countermeasureMode === 'gnss_spoofing' &&
        cfg.rfJammer.spoofScenario === 'safe_zone') ||
        (cfg.rfJammer.countermeasureMode === 'takeover' &&
          cfg.rfJammer.takeoverCommand === 'escort_safe_zone'));
    this.safeZonePadGroup.visible = showSafeZone;

    if (!isJammer) {
      this.jammerUavOverride = false;
      this.cyberCommandLine.visible = false;
      this.spoofGuideLine.visible = false;
    }
    if (cfg.rfJammer.countermeasureMode !== 'takeover' || !cfg.rfJammer.txEnabled) {
      this.takeoverProgressPct = 0;
    }

    // 2. Urban 3D Buildings Smooth GSAP Rise / Retract
    if (cfg.urbanMode) {
      if (!this.urbanGroup.visible) {
        this.urbanGroup.visible = true;
        this.urbanGroup.children.forEach((child, idx) => {
          child.scale.y = 0.01;
          gsap.to(child.scale, {
            y: 1,
            duration: 0.55,
            delay: Math.min(0.28, idx * 0.008),
            ease: 'power2.out',
          });
        });
      }
    } else if (this.urbanGroup.visible) {
      gsap.to(
        this.urbanGroup.children.map((c) => c.scale),
        {
          y: 0.01,
          duration: 0.35,
          ease: 'power2.in',
          onComplete: () => {
            if (!this.config.urbanMode) this.urbanGroup.visible = false;
          },
        }
      );
    }

    // 3. Subsystem 1: RF Sensor 3D Dome & Antenna Morphing (GSAP)
    this.rfSensorRig.omniArrayGroup.visible = cfg.rfSensor.antennaType === 'omni';
    this.rfSensorRig.sectorPanelPivot.visible = cfg.rfSensor.antennaType === 'sector';
    gsap.to(this.rfSensorRig.sectorPanelPivot.rotation, {
      y: -THREE.MathUtils.degToRad(cfg.rfSensor.sectorAzimuthDeg),
      duration: dur,
      ease: 'power2.out',
    });

    const rfMetrics = getRFSensorDomeMetrics(cfg.rfSensor);
    const rfFlatten = Math.max(0.32, 0.92 - (cfg.rfSensor.antennaGainDbi / 18) * 0.56);
    const rfSpan = cfg.rfSensor.antennaType === 'omni' ? 360 : 90;
    const nextRfKey = `${Math.round(rfMetrics.coneOfSilenceHalfAngleDeg)}_${rfSpan}_${rfFlatten.toFixed(2)}`;
    if (nextRfKey !== this.rfDomeKey) {
      this.rfDomeKey = nextRfKey;
      const newGeo = createCoverageDomeGeometry(rfMetrics.coneOfSilenceHalfAngleDeg, rfSpan, rfFlatten);
      this.rfDomeMesh.geometry.dispose();
      this.rfDomeMesh.geometry = newGeo;
      this.rfDomeWire.geometry = newGeo;
      const newRim = createConeOfSilenceRimGeometry(rfMetrics.coneOfSilenceHalfAngleDeg, rfFlatten);
      this.rfConeRim.geometry.dispose();
      this.rfConeRim.geometry = newRim;
    }
    const rfRadiusU = rfMetrics.maxRangeM * UNITS_PER_METER;
    gsap.to(this.rfDomeGroup.scale, {
      x: rfRadiusU,
      y: rfRadiusU,
      z: rfRadiusU,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to(this.rfDomeGroup.rotation, {
      y: cfg.rfSensor.antennaType === 'sector' ? -THREE.MathUtils.degToRad(cfg.rfSensor.sectorAzimuthDeg) : 0,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });

    // 4. Subsystem 2: AESA Radar 3D Dome & Phased Array Morphing (1-face / Rotating 360° / 3-face / 4-face)
    const aesaCfg = cfg.aesaRadar.arrayConfig;
    const isSingleOrRotating = aesaCfg === 'single-120' || aesaCfg === 'rotating-360';
    this.aesaRadarRig.singleFaceGroup.visible = isSingleOrRotating;
    this.aesaRadarRig.triFaceGroup.visible = aesaCfg === 'tri-360';
    this.aesaRadarRig.quadFaceGroup.visible = aesaCfg === 'quad-360';

    if (aesaCfg === 'rotating-360') {
      // Kill static GSAP rotation tweens so updateSimulation drives smooth mechanical rotation
      gsap.killTweensOf(this.aesaRadarRig.singleFaceGroup.rotation);
      gsap.killTweensOf(this.aesaDomeGroup.rotation);
    } else {
      gsap.to(this.aesaRadarRig.singleFaceGroup.rotation, {
        y: -THREE.MathUtils.degToRad(cfg.aesaRadar.arrayAzimuthDeg),
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }

    // Visually tilt the 1-face planar AESA panel to reflect the configured elevation coverage
    const targetPanelTiltDeg = THREE.MathUtils.clamp(cfg.aesaRadar.maxElevationDeg * 0.45, 7, 34);
    gsap.to(this.aesaRadarRig.singleFaceTiltGroup.rotation, {
      x: THREE.MathUtils.degToRad(targetPanelTiltDeg - 16),
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });

    const aesaMetrics = getAESARadarDomeMetrics(cfg.aesaRadar);
    const aesaSpan =
      aesaCfg === 'single-120'
        ? Math.max(30, Math.min(150, cfg.aesaRadar.sectorSpanDeg))
        : aesaCfg === 'rotating-360'
          ? 120
          : 360;
    const nextAesaKey = `${Math.round(aesaMetrics.coneOfSilenceHalfAngleDeg)}_${Math.round(aesaSpan)}`;
    if (nextAesaKey !== this.aesaDomeKey) {
      this.aesaDomeKey = nextAesaKey;
      const newGeo = createCoverageDomeGeometry(
        aesaMetrics.coneOfSilenceHalfAngleDeg,
        aesaSpan,
        1.0,
        true
      );
      this.aesaDomeMesh.geometry.dispose();
      this.aesaDomeMesh.geometry = newGeo;
      this.aesaDomeWire.geometry = newGeo;
      const newRim = createConeOfSilenceRimGeometry(
        aesaMetrics.coneOfSilenceHalfAngleDeg,
        1.0,
        aesaSpan
      );
      this.aesaConeRim.geometry.dispose();
      this.aesaConeRim.geometry = newRim;
    }
    this.aesaConeRim.visible = true;
    const aesaRadiusU = aesaMetrics.maxRangeM * UNITS_PER_METER;
    gsap.to(this.aesaDomeGroup.scale, {
      x: aesaRadiusU,
      y: aesaRadiusU,
      z: aesaRadiusU,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    if (aesaCfg !== 'rotating-360') {
      gsap.to(this.aesaDomeGroup.rotation, {
        y: aesaCfg === 'single-120' ? -THREE.MathUtils.degToRad(cfg.aesaRadar.arrayAzimuthDeg) : 0,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }

    // 4B. Subsystem 3: EO/IR Optical & Thermal Frustum Morphing (GSAP)
    const eoMetrics = getEOIRMetrics(cfg.eoIr);
    const eoRangeU = eoMetrics.maxIdentificationRangeM * UNITS_PER_METER;
    const halfH = Math.tan(THREE.MathUtils.degToRad(eoMetrics.horizontalFovDeg / 2)) * eoRangeU;
    const halfV = Math.tan(THREE.MathUtils.degToRad(eoMetrics.verticalFovDeg / 2)) * eoRangeU;
    gsap.to(this.eoIrFrustumFill.scale, {
      x: halfH,
      y: halfV,
      z: eoRangeU,
      duration: dur,
      ease: 'power2.out',
    });
    gsap.to(this.eoIrFrustumEdges.scale, {
      x: halfH,
      y: halfV,
      z: eoRangeU,
      duration: dur,
      ease: 'power2.out',
    });

    const isThermal = cfg.eoIr.sensorMode !== 'eo';
    (this.eoIrFrustumFill.material as THREE.MeshBasicMaterial).color.setHex(
      isThermal ? 0xf97316 : 0x38bdf8
    );
    (this.eoIrFrustumEdges.material as THREE.LineBasicMaterial).color.setHex(
      isThermal ? 0xfdba74 : 0x7dd3fc
    );
    this.eoIrRig.eoLensMat.emissiveIntensity = isThermal ? 0.15 : 1.1;
    this.eoIrRig.irLensMat.emissiveIntensity = isThermal ? 1.35 : 0.2;

    // 4C. Switch active 3D UAV airframe mesh (DJI Mini / DJI Matrice / Fixed-Wing / Quadcopter / Hexacopter)
    const activeUavType = cfg.eoIr.targetUavType;
    (Object.keys(this.uavRig.variants) as Array<keyof typeof this.uavRig.variants>).forEach((k) => {
      this.uavRig.variants[k].visible = k === activeUavType;
    });

    // 5. Subsystem 4: Electronic Suppression (Jamming / GNSS Spoofing / Takeover)
    this.rfJammerRig.directionalGunGroup.visible = cfg.rfJammer.antennaType === 'directional';
    this.rfJammerRig.omniCrownGroup.visible = cfg.rfJammer.antennaType === 'omni';

    const jamMetrics = getRFJammerMetrics(cfg.rfJammer);
    const jamRangeU = jamMetrics.effectiveRangeM * UNITS_PER_METER;

    // Position Pilot Station smoothly (arbitrary map-placed azimuth & distance in RF Sensor, Fusion & Jammer)
    const pilotAz = isRF || isFusion ? cfg.rfSensor.pilotAzimuthDeg : cfg.rfJammer.pilotAzimuthDeg;
    const pilotDistM = isRF || isFusion ? cfg.rfSensor.pilotDistanceM : cfg.rfJammer.pilotDistanceM;
    const pilotXZ = azimuthToXZ(pilotAz, pilotDistM * UNITS_PER_METER);
    gsap.to(this.pilotStationGroup.position, {
      x: pilotXZ.x,
      z: pilotXZ.z,
      duration: dur,
      ease: 'power2.out',
    });

    // Position Safe Recovery Zone Pad smoothly with GSAP
    const safeXZ = azimuthToXZ(
      cfg.rfJammer.safeZoneAzimuthDeg,
      cfg.rfJammer.safeZoneDistanceM * UNITS_PER_METER
    );
    gsap.to(this.safeZonePadGroup.position, {
      x: safeXZ.x,
      z: safeXZ.z,
      duration: dur,
      ease: 'power2.out',
    });

    // Distinct tactical 3D beam palette per countermeasure mode
    const modePalette =
      cfg.rfJammer.countermeasureMode === 'gnss_spoofing'
        ? { main: 0xa855f7, wire: 0xd8b4fe, ring: 0xe9d5ff }
        : cfg.rfJammer.countermeasureMode === 'takeover'
          ? { main: 0x06b6d4, wire: 0x67e8f9, ring: 0xa5f3fc }
          : { main: 0xf97316, wire: 0xfb923c, ring: 0xfef08a };

    (this.jammerOmniMesh.material as THREE.MeshPhysicalMaterial).color.setHex(modePalette.main);
    (this.jammerOmniMesh.material as THREE.MeshPhysicalMaterial).emissive.setHex(modePalette.main);
    (this.jammerOmniWire.material as THREE.MeshBasicMaterial).color.setHex(modePalette.wire);
    (this.jammerDirConeMesh.material as THREE.MeshBasicMaterial).color.setHex(modePalette.main);
    (this.jammerDirWireMesh.material as THREE.MeshBasicMaterial).color.setHex(modePalette.wire);
    this.rfJammerRig.emitterGlowMat.color.setHex(modePalette.main);
    this.rfJammerRig.emitterGlowMat.emissive.setHex(modePalette.main);
    for (const r of this.jammerWaveRings) {
      (r.material as THREE.MeshBasicMaterial).color.setHex(modePalette.ring);
    }

    // Smoothly morph Jammer Omni Dome & Directional Beam Length + Opening Angle
    const jamBeamHalfDeg = Math.max(8, Math.min(45, (cfg.rfJammer.beamwidthDeg ?? 44) / 2));
    const dirConeWidthScale =
      Math.tan(THREE.MathUtils.degToRad(jamBeamHalfDeg)) /
      Math.tan(THREE.MathUtils.degToRad(22));

    gsap.to(this.jammerDomeGroup.scale, {
      x: jamRangeU,
      y: jamRangeU,
      z: jamRangeU,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });

    gsap.to(this.jammerDirConeMesh.scale, {
      x: jamRangeU * dirConeWidthScale,
      y: jamRangeU * dirConeWidthScale,
      z: jamRangeU,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });
    gsap.to(this.jammerDirWireMesh.scale, {
      x: jamRangeU * dirConeWidthScale,
      y: jamRangeU * dirConeWidthScale,
      z: jamRangeU,
      duration: dur,
      ease: 'power2.out',
      overwrite: 'auto',
    });

    // TX ON vs TX OFF visual glow & opacity transitions
    const txActive = cfg.rfJammer.txEnabled;
    gsap.to(this.rfJammerRig.emitterGlowMat, {
      emissiveIntensity: txActive ? 2.2 : 0.15,
      duration: 0.35,
    });
    gsap.to(this.jammerOmniMesh.material as THREE.MeshPhysicalMaterial, {
      opacity: txActive ? 0.18 : 0.04,
      duration: 0.35,
    });
    gsap.to(this.jammerDirConeMesh.material as THREE.MeshBasicMaterial, {
      opacity: txActive ? 0.28 : 0.06,
      duration: 0.35,
    });
    gsap.to(this.jammerDirWireMesh.material as THREE.MeshBasicMaterial, {
      opacity: txActive ? 0.32 : 0.1,
      duration: 0.35,
    });
  }

  /* ==========================================================================
   * LEAFLET TILE SYNCHRONIZATION TO 3D GROUND TEXTURE (WITH CORS FALLBACK)
   * ========================================================================== */

  private loadTerrainMapTexture(coords: StationCoords, layer: MapLayerType) {
    const version = ++this.tileLoadVersion;
    const zoom = 14;
    const { xFloat, yFloat, tx, ty } = latLngToTileXY(coords.lat, coords.lng, zoom);
    const fracX = xFloat - tx;
    const fracY = yFloat - ty;

    const tileSize = 256;
    const canvas = document.createElement('canvas');
    canvas.width = tileSize * 3;
    canvas.height = tileSize * 3;
    const ctx = canvas.getContext('2d')!;

    // Start with dark tactical base underneath
    ctx.fillStyle = '#09111f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let loadedCount = 0;
    let successCount = 0;
    const total = 9;

    const finalize = () => {
      if (this.disposed || version !== this.tileLoadVersion) return;

      if (successCount === 0) {
        // Complete CORS/offline fallback: keep crisp procedural tactical terrain texture
        this.groundMat.map = this.fallbackTerrainTex;
        this.groundMat.needsUpdate = true;
        return;
      }

      // Darken street/satellite slightly so 3D glowing domes & tactical beams pop cleanly
      if (layer === 'street') {
        ctx.fillStyle = 'rgba(6, 11, 20, 0.42)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else if (layer === 'satellite') {
        ctx.fillStyle = 'rgba(6, 11, 20, 0.28)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      // Subtle horizon vignette blend into fog
      const grad = ctx.createRadialGradient(
        canvas.width / 2,
        canvas.height / 2,
        canvas.width * 0.2,
        canvas.width / 2,
        canvas.height / 2,
        canvas.width * 0.52
      );
      grad.addColorStop(0, 'rgba(6, 11, 20, 0)');
      grad.addColorStop(1, 'rgba(6, 11, 20, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const newTex = new THREE.CanvasTexture(canvas);
      newTex.colorSpace = THREE.SRGBColorSpace;
      newTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      newTex.needsUpdate = true;

      if (this.currentMapTexture) {
        this.currentMapTexture.dispose();
      }
      this.currentMapTexture = newTex;
      this.groundMat.map = newTex;
      this.groundMat.needsUpdate = true;
    };

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const drawX = (dx + 1) * tileSize - (fracX - 0.5) * tileSize;
        const drawY = (dy + 1) * tileSize - (fracY - 0.5) * tileSize;

        img.onload = () => {
          if (this.disposed || version !== this.tileLoadVersion) return;
          try {
            ctx.drawImage(img, drawX, drawY, tileSize, tileSize);
            successCount++;
          } catch {
            // Tainted canvas guard
          }
          loadedCount++;
          if (loadedCount === total) finalize();
        };
        img.onerror = () => {
          loadedCount++;
          if (loadedCount === total) finalize();
        };
        img.src = getTileUrl(layer, zoom, tx + dx, ty + dy);
      }
    }
  }

  /* ==========================================================================
   * PER-FRAME SIMULATION TICK & RAYCASTER LOS CHECK
   * ========================================================================== */

  private checkUrbanLOS(originY: number, targetPosU: THREE.Vector3): { isNLOS: boolean; hitPoint: THREE.Vector3 | null } {
    if (!this.config.urbanMode || !this.urbanGroup.visible || this.buildingColliders.length === 0) {
      return { isNLOS: false, hitPoint: null };
    }

    this._originV.set(0, originY, 0);
    this._dirV.copy(targetPosU).sub(this._originV);
    const dist = this._dirV.length();
    if (dist < 0.5) return { isNLOS: false, hitPoint: null };
    this._dirV.divideScalar(dist);

    this.raycaster.set(this._originV, this._dirV);
    this.raycaster.near = 0.5;
    this.raycaster.far = dist - 0.8;

    const hits = this.raycaster.intersectObjects(this.buildingColliders, false);
    if (hits.length > 0) {
      return { isNLOS: true, hitPoint: hits[0].point };
    }
    return { isNLOS: false, hitPoint: null };
  }

  private updateSimulation(dt: number) {
    this.elapsedSec += dt;
    const cfg = this.config;

    // 1. Spin UAV rotors & fixed-wing pusher propeller continuously
    for (let i = 0; i < this.uavRig.rotors.length; i++) {
      this.uavRig.rotors[i].rotation.y += dt * (i % 2 === 0 ? 42 : -42);
    }
    for (let i = 0; i < this.uavRig.pusherProps.length; i++) {
      this.uavRig.pusherProps[i].rotation.z += dt * 48;
    }

    // 2. Determine antenna/gimbal origin height & current UAV orbit parameters
    const stationOriginY =
      cfg.subsystem === 'rf-sensor'
        ? 4.65
        : cfg.subsystem === 'aesa-radar'
          ? 3.65
          : cfg.subsystem === 'eo-ir'
            ? 4.5
            : 3.83;

    this.uavPrevPosU.copy(this.uavPosU);

    // Compute preliminary LOS at current UAV position
    const losCheck = this.checkUrbanLOS(stationOriginY, this.uavPosU);

    // 3. Subsystem-specific UAV kinematics & 3D effects
    const pilotPosMeters = {
      x: this.pilotStationGroup.position.x * METERS_PER_UNIT,
      z: this.pilotStationGroup.position.z * METERS_PER_UNIT,
    };

    const isFusion = cfg.subsystem === 'sensor-fusion';

    const isAutonomousSilent = cfg.rfSensor.uavFlightMode === 'autonomous_silent';
    const isJammerOverride = cfg.subsystem === 'rf-jammer' && this.jammerUavOverride;

    // Advance nominal orbit, autonomous 4-waypoint patrol, or hold exact map-placed UAV coordinates
    if (!isJammerOverride) {
      const targetAltM =
        cfg.subsystem === 'rf-sensor'
          ? cfg.rfSensor.uavAltitudeM
          : cfg.subsystem === 'aesa-radar'
            ? cfg.aesaRadar.uavAltitudeM
            : cfg.subsystem === 'eo-ir'
              ? cfg.eoIr.uavAltitudeM
              : isFusion
                ? cfg.sensorFusion.uavAltitudeM
                : 95;
      const targetAltU = targetAltM * UNITS_PER_METER;

      let desiredX: number;
      let desiredZ: number;

      if (cfg.customUavRelMeters) {
        desiredX = cfg.customUavRelMeters.x * UNITS_PER_METER;
        desiredZ = cfg.customUavRelMeters.z * UNITS_PER_METER;
        this.autonomousPathLine.visible = false;
      } else {
        const targetOrbitM =
          cfg.subsystem === 'rf-sensor'
            ? cfg.rfSensor.uavOrbitDistanceM
            : cfg.subsystem === 'aesa-radar'
              ? cfg.aesaRadar.uavOrbitDistanceM
              : cfg.subsystem === 'eo-ir'
                ? cfg.eoIr.uavOrbitDistanceM
                : isFusion
                  ? cfg.sensorFusion.uavOrbitDistanceM
                  : 430;
        const targetRadiusU = targetOrbitM * UNITS_PER_METER;

        const angularSpd = Math.min(0.55, Math.max(0.14, 18 / Math.max(80, targetOrbitM)));
        this.uavOrbitAngleRad += dt * angularSpd;

        if (isAutonomousSilent) {
          // 4-waypoint pre-programmed INS/GNSS diamond patrol loop
          const wp: [number, number][] = [
            [0, -targetRadiusU],
            [targetRadiusU, 0],
            [0, targetRadiusU],
            [-targetRadiusU, 0],
          ];
          const normT = ((this.uavOrbitAngleRad / (Math.PI * 2)) % 1 + 1) % 1;
          const scaled = normT * 4;
          const segIdx = Math.floor(scaled) % 4;
          const nextIdx = (segIdx + 1) % 4;
          const frac = scaled - Math.floor(scaled);
          desiredX = wp[segIdx][0] + (wp[nextIdx][0] - wp[segIdx][0]) * frac;
          desiredZ = wp[segIdx][1] + (wp[nextIdx][1] - wp[segIdx][1]) * frac;

          this.autonomousPathLine.visible = true;
          const pathAttr = this.autonomousPathLine.geometry.attributes.position as THREE.BufferAttribute;
          pathAttr.setXYZ(0, wp[0][0], targetAltU, wp[0][1]);
          pathAttr.setXYZ(1, wp[1][0], targetAltU, wp[1][1]);
          pathAttr.setXYZ(2, wp[2][0], targetAltU, wp[2][1]);
          pathAttr.setXYZ(3, wp[3][0], targetAltU, wp[3][1]);
          pathAttr.setXYZ(4, wp[0][0], targetAltU, wp[0][1]);
          pathAttr.needsUpdate = true;
          this.autonomousPathLine.computeLineDistances();
        } else {
          this.autonomousPathLine.visible = false;
          desiredX = Math.sin(this.uavOrbitAngleRad) * targetRadiusU;
          desiredZ = -Math.cos(this.uavOrbitAngleRad) * targetRadiusU;
        }
      }

      const desiredY = targetAltU + Math.sin(this.elapsedSec * 1.4) * 0.25;

      const dampK = 1 - Math.exp(-5.5 * dt);
      this.uavPosU.x += (desiredX - this.uavPosU.x) * dampK;
      this.uavPosU.y += (desiredY - this.uavPosU.y) * dampK;
      this.uavPosU.z += (desiredZ - this.uavPosU.z) * dampK;
    } else {
      this.autonomousPathLine.visible = false;
    }

    // Live UAV coordinates in real meters
    const uavAzNowDeg = xzToAzimuthDeg(this.uavPosU.x, this.uavPosU.z);
    const uavHorizU = Math.max(0.5, Math.hypot(this.uavPosU.x, this.uavPosU.z));
    const uavElevFromEOIRDeg = THREE.MathUtils.radToDeg(Math.atan2(this.uavPosU.y - 4.5, uavHorizU));
    const uavElevFromJammerDeg = THREE.MathUtils.radToDeg(Math.atan2(this.uavPosU.y - 3.83, uavHorizU));

    const uavPosMeters = {
      x: this.uavPosU.x * METERS_PER_UNIT,
      y: this.uavPosU.y * METERS_PER_UNIT,
      z: this.uavPosU.z * METERS_PER_UNIT,
    };

    const rawUavSpeedMs =
      (this.uavPosU.distanceTo(this.uavPrevPosU) * METERS_PER_UNIT) / Math.max(0.001, dt);
    const uavSpeedMs = Math.min(35, rawUavSpeedMs);
    const velDx = this.uavPosU.x - this.uavPrevPosU.x;
    const velDz = this.uavPosU.z - this.uavPrevPosU.z;
    const uavHeadingDeg =
      Math.hypot(velDx, velDz) > 0.0005
        ? xzToAzimuthDeg(velDx, velDz)
        : normalizeAngleDeg(uavAzNowDeg + 90);

    // 3A. Evaluate RF Sensor & AESA Radar first (needed both standalone and as Sensor Fusion cue sources)
    const rfTelem = computeRFSensorPhysics(
      cfg.rfSensor,
      uavPosMeters,
      losCheck.isNLOS,
      pilotPosMeters,
      cfg.coords,
      uavSpeedMs,
      uavHeadingDeg,
      cfg.eoIr.targetUavType
    );

    // Update Clutter Birds when AESA Radar is visible
    const birdBlips: BirdBlip[] = [];
    if (
      (cfg.subsystem === 'aesa-radar' || (isFusion && cfg.sensorFusion.enableRadar)) &&
      cfg.aesaRadar.enableBirds
    ) {
      for (let i = 0; i < this.birdAgents.length; i++) {
        const b = this.birdAgents[i];
        b.angle += dt * b.angularSpeed;
        const bx = Math.sin(b.angle) * b.orbitRadiusU;
        const bz = -Math.cos(b.angle) * b.orbitRadiusU;
        const by = b.baseAltU + Math.sin(this.elapsedSec * 2.1 + b.flapOffset) * 0.55;
        b.rig.group.position.set(bx, by, bz);

        const heading = b.angle + (b.angularSpeed > 0 ? Math.PI / 2 : -Math.PI / 2);
        b.rig.group.rotation.y = -heading;

        const flap = Math.sin(this.elapsedSec * 13 + b.flapOffset) * 0.55;
        b.rig.leftWing.rotation.z = flap;
        b.rig.rightWing.rotation.z = -flap;

        birdBlips.push({
          id: i + 1,
          distanceM: Math.hypot(bx, bz) * METERS_PER_UNIT,
          azimuthDeg: xzToAzimuthDeg(bx, bz),
          altitudeM: by * METERS_PER_UNIT,
          rcsM2: b.rcsM2,
        });
      }
    }

    // Rotating 360° mechanical radar sweep (RPM * 360 / 60 = RPM * 6 deg/s) vs electronic scan
    const isRotatingRadar = cfg.aesaRadar.arrayConfig === 'rotating-360';
    const scanAzimuthDeg = isRotatingRadar
      ? normalizeAngleDeg(this.elapsedSec * cfg.aesaRadar.rotationRpm * 6)
      : normalizeAngleDeg(this.elapsedSec * 140);

    if (isRotatingRadar) {
      const rotY = -THREE.MathUtils.degToRad(scanAzimuthDeg);
      this.aesaRadarRig.singleFaceGroup.rotation.y = rotY;
      this.aesaDomeGroup.rotation.y = rotY;
    }

    const aesaTelem = computeAESARadarPhysics(
      cfg.aesaRadar,
      uavPosMeters,
      uavSpeedMs,
      losCheck.isNLOS,
      scanAzimuthDeg,
      birdBlips
    );

    // 3B. Compute Sensor Fusion Cue & Drive EO/IR Gimbal (Slew-to-Cue vs Standalone EO/IR)
    const fusionCue = computeSensorFusionCue(cfg.sensorFusion, rfTelem, aesaTelem, this.elapsedSec);
    let effectiveFusionZoom = cfg.eoIr.opticalZoom;

    if (isFusion) {
      if (
        cfg.sensorFusion.enableEOIR &&
        cfg.sensorFusion.slewToCueEnabled &&
        fusionCue.cueAzimuthDeg !== null &&
        fusionCue.cueElevationDeg !== null
      ) {
        // Slew-to-Cue servo actuation: high-speed pan-tilt directly onto RF/Radar cue coordinates
        const diffAz = ((fusionCue.cueAzimuthDeg - this.eoIrCurrentAzDeg + 540) % 360) - 180;
        const maxPanStep = 82 * dt;
        const panStep = THREE.MathUtils.clamp(diffAz * Math.min(1, dt * 7.5), -maxPanStep, maxPanStep);
        this.eoIrCurrentAzDeg = normalizeAngleDeg(this.eoIrCurrentAzDeg + panStep);

        const diffEl = fusionCue.cueElevationDeg - this.eoIrCurrentElevDeg;
        const maxTiltStep = 60 * dt;
        const tiltStep = THREE.MathUtils.clamp(diffEl * Math.min(1, dt * 7.5), -maxTiltStep, maxTiltStep);
        this.eoIrCurrentElevDeg += tiltStep;

        if (cfg.sensorFusion.autoOpticalZoom && fusionCue.cueRangeM !== null) {
          effectiveFusionZoom = Math.round(
            THREE.MathUtils.clamp(fusionCue.cueRangeM / 42, 4, 40)
          );
        }
      } else {
        // Uncued optical patrol sweep when Slew-to-Cue is OFF or no sensor cue is present
        this.eoIrCurrentAzDeg = normalizeAngleDeg(this.eoIrCurrentAzDeg + 20 * dt);
        this.eoIrCurrentElevDeg += (14 - this.eoIrCurrentElevDeg) * Math.min(1, dt * 4);
      }

      // Dynamically resize EO/IR 3D optical frustum to match live fusion auto-zoom
      const liveEoMetrics = getEOIRMetrics({ ...cfg.eoIr, opticalZoom: effectiveFusionZoom });
      const liveRangeU = liveEoMetrics.maxIdentificationRangeM * UNITS_PER_METER;
      const liveHalfH = Math.tan(THREE.MathUtils.degToRad(liveEoMetrics.horizontalFovDeg / 2)) * liveRangeU;
      const liveHalfV = Math.tan(THREE.MathUtils.degToRad(liveEoMetrics.verticalFovDeg / 2)) * liveRangeU;
      const zLerp = Math.min(1, dt * 6);
      this.eoIrFrustumFill.scale.lerp(this._targetV.set(liveHalfH, liveHalfV, liveRangeU), zLerp);
      this.eoIrFrustumEdges.scale.copy(this.eoIrFrustumFill.scale);
    } else if (cfg.eoIr.autoTrack && !losCheck.isNLOS) {
      const diffAz = ((uavAzNowDeg - this.eoIrCurrentAzDeg + 540) % 360) - 180;
      this.eoIrCurrentAzDeg = normalizeAngleDeg(this.eoIrCurrentAzDeg + diffAz * Math.min(1, dt * 8));
      this.eoIrCurrentElevDeg += (uavElevFromEOIRDeg - this.eoIrCurrentElevDeg) * Math.min(1, dt * 8);
    } else if (!cfg.eoIr.autoTrack) {
      const diffAz = ((cfg.eoIr.manualAzimuthDeg - this.eoIrCurrentAzDeg + 540) % 360) - 180;
      this.eoIrCurrentAzDeg = normalizeAngleDeg(this.eoIrCurrentAzDeg + diffAz * Math.min(1, dt * 7));
      this.eoIrCurrentElevDeg +=
        (cfg.eoIr.manualElevationDeg - this.eoIrCurrentElevDeg) * Math.min(1, dt * 7);
    }

    const eoPanRad = -THREE.MathUtils.degToRad(this.eoIrCurrentAzDeg);
    const eoTiltRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(this.eoIrCurrentElevDeg, -12, 86));
    this.eoIrRig.panGroup.rotation.y = eoPanRad;
    this.eoIrRig.tiltGroup.rotation.x = eoTiltRad;
    this.eoIrFrustumPivot.rotation.order = 'YXZ';
    this.eoIrFrustumPivot.rotation.y = eoPanRad;
    this.eoIrFrustumPivot.rotation.x = eoTiltRad;

    // Determine Swarm-aware Jammer aim target when Swarm + Auto-Track is active
    const swarmEnabled = cfg.swarm.enabled;
    const swarmCount = swarmEnabled
      ? Math.max(2, Math.min(MAX_SWARM_FOLLOWERS + 1, cfg.swarm.count))
      : 1;
    let aimTargetPosU = this.uavPosU;
    let activeJamTargetId: string | null = swarmEnabled ? 'SWM-01' : null;

    if (swarmEnabled && cfg.subsystem === 'rf-jammer') {
      if (cfg.swarm.jammerSwarmPolicy === 'time_share_slew') {
        this.activeJamSwarmIdx = Math.floor(this.elapsedSec / 1.7) % swarmCount;
      } else {
        // Priority Threat: aim at closest unsuppressed swarm drone (or closest overall)
        let bestIdx = 0;
        let bestScore = Infinity;
        for (let idx = 0; idx < swarmCount; idx++) {
          const p = idx === 0 ? this.uavPosU : this.swarmAgents[idx - 1].posU;
          const distU = Math.hypot(p.x, p.y, p.z);
          const alreadyOverride =
            idx === 0 ? this.jammerUavOverride : this.swarmAgents[idx - 1].jamOverride;
          const penalty = alreadyOverride ? 80 : 0;
          if (distU + penalty < bestScore) {
            bestScore = distU + penalty;
            bestIdx = idx;
          }
        }
        this.activeJamSwarmIdx = bestIdx;
      }
      aimTargetPosU =
        this.activeJamSwarmIdx === 0
          ? this.uavPosU
          : this.swarmAgents[this.activeJamSwarmIdx - 1].posU;
      activeJamTargetId = `SWM-${String(this.activeJamSwarmIdx + 1).padStart(2, '0')}`;
    } else {
      this.activeJamSwarmIdx = 0;
    }

    const jamTargetAzDeg = xzToAzimuthDeg(aimTargetPosU.x, aimTargetPosU.z);
    const jamTargetHorizU = Math.max(0.5, Math.hypot(aimTargetPosU.x, aimTargetPosU.z));
    const jamTargetElevDeg = THREE.MathUtils.radToDeg(
      Math.atan2(aimTargetPosU.y - 3.83, jamTargetHorizU)
    );

    // Update Jammer Aim Azimuth/Elevation (Auto-Track vs Manual)
    if (cfg.rfJammer.autoTrack) {
      const diff = ((jamTargetAzDeg - this.jammerCurrentAimAzDeg + 540) % 360) - 180;
      const trackRate = swarmEnabled ? 11 : 6;
      this.jammerCurrentAimAzDeg = normalizeAngleDeg(
        this.jammerCurrentAimAzDeg + diff * Math.min(1, dt * trackRate)
      );
      this.jammerCurrentAimElevDeg +=
        (jamTargetElevDeg - this.jammerCurrentAimElevDeg) * Math.min(1, dt * trackRate);
    } else {
      const diff = ((cfg.rfJammer.manualAzimuthDeg - this.jammerCurrentAimAzDeg + 540) % 360) - 180;
      this.jammerCurrentAimAzDeg = normalizeAngleDeg(this.jammerCurrentAimAzDeg + diff * Math.min(1, dt * 7));
      const targetManualElev = THREE.MathUtils.clamp(cfg.rfJammer.manualElevationDeg ?? 15, -10, 82);
      this.jammerCurrentAimElevDeg += (targetManualElev - this.jammerCurrentAimElevDeg) * Math.min(1, dt * 7);
    }

    const panRad = -THREE.MathUtils.degToRad(this.jammerCurrentAimAzDeg);
    const tiltRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(this.jammerCurrentAimElevDeg, -10, 82));
    this.rfJammerRig.panGroup.rotation.y = panRad;
    this.rfJammerRig.tiltGroup.rotation.x = tiltRad;
    this.jammerDirBeamPivot.rotation.order = 'YXZ';
    this.jammerDirBeamPivot.rotation.y = panRad;
    this.jammerDirBeamPivot.rotation.x = tiltRad;

    const effectiveEoIrParams = isFusion
      ? { ...cfg.eoIr, opticalZoom: effectiveFusionZoom }
      : cfg.eoIr;
    const eoIrTelem = computeEOIRPhysics(
      effectiveEoIrParams,
      uavPosMeters,
      this.eoIrCurrentAzDeg,
      this.eoIrCurrentElevDeg,
      losCheck.isNLOS
    );

    const fusionTelem = computeSensorFusionPhysics(
      cfg.sensorFusion,
      fusionCue,
      rfTelem,
      aesaTelem,
      eoIrTelem,
      this.eoIrCurrentAzDeg,
      this.eoIrCurrentElevDeg,
      effectiveFusionZoom,
      uavPosMeters,
      uavSpeedMs
    );

    // Advance Protocol Takeover handshake progress when conditions hold (blocked if UAV is RF-silent autonomous)
    const jamBeamHalfDeg = Math.max(8, Math.min(45, (cfg.rfJammer.beamwidthDeg ?? 44) / 2));
    const aimAzRad = THREE.MathUtils.degToRad(this.jammerCurrentAimAzDeg);
    const aimElRad = THREE.MathUtils.degToRad(this.jammerCurrentAimElevDeg);
    if (
      !isAutonomousSilent &&
      cfg.subsystem === 'rf-jammer' &&
      cfg.rfJammer.countermeasureMode === 'takeover' &&
      cfg.rfJammer.txEnabled
    ) {
      const jamRangeM = getRFJammerMetrics(cfg.rfJammer).effectiveRangeM;
      const distM = Math.hypot(uavPosMeters.x, uavPosMeters.y, uavPosMeters.z);
      const leadHorizU = Math.max(0.5, Math.hypot(this.uavPosU.x, this.uavPosU.z));
      const leadElRad = Math.atan2(this.uavPosU.y - 3.83, leadHorizU);
      const leadAzRad = THREE.MathUtils.degToRad(uavAzNowDeg);
      const cosErr = THREE.MathUtils.clamp(
        Math.cos(leadElRad) * Math.cos(aimElRad) * Math.cos(leadAzRad - aimAzRad) +
          Math.sin(leadElRad) * Math.sin(aimElRad),
        -1,
        1
      );
      const aimErr = THREE.MathUtils.radToDeg(Math.acos(cosErr));
      const aimed = cfg.rfJammer.antennaType === 'omni' || aimErr <= jamBeamHalfDeg;
      if (!losCheck.isNLOS && aimed && distM <= jamRangeM) {
        this.takeoverProgressPct = Math.min(100, this.takeoverProgressPct + dt * 42);
      } else if (this.takeoverProgressPct < 100) {
        this.takeoverProgressPct = Math.max(0, this.takeoverProgressPct - dt * 28);
      }
    } else {
      this.takeoverProgressPct = 0;
    }

    const sweepPhase = (this.elapsedSec * 0.85) % 1;
    const jammerTelem = computeRFJammerPhysics(
      cfg.rfJammer,
      uavPosMeters,
      pilotPosMeters,
      this.jammerCurrentAimAzDeg,
      losCheck.isNLOS,
      sweepPhase,
      this.takeoverProgressPct,
      cfg.rfSensor.uavFlightMode,
      this.jammerCurrentAimElevDeg
    );

    // 4. Execute Soft-Kill Countermeasure UAV Flight Behavior in Real Time!
    if (cfg.subsystem === 'rf-jammer') {
      const fs = jammerTelem.failSafeState;
      if (fs === 'FORCED_LANDING') {
        this.jammerUavOverride = true;
        this.uavPosU.y = Math.max(0.35, this.uavPosU.y - dt * 1.6);
        this.uavRig.group.rotation.z =
          this.uavPosU.y <= 0.38 ? 0 : Math.sin(this.elapsedSec * 8) * 0.08;
      } else if (fs === 'RTH') {
        this.jammerUavOverride = true;
        const dx = this.pilotStationGroup.position.x - this.uavPosU.x;
        const dz = this.pilotStationGroup.position.z - this.uavPosU.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.8) {
          const rthSpeedU = 2.6;
          this.uavPosU.x += (dx / dist) * rthSpeedU * dt;
          this.uavPosU.z += (dz / dist) * rthSpeedU * dt;
          this.uavPosU.y += (6.5 - this.uavPosU.y) * Math.min(1, dt * 1.5);
        } else {
          this.uavPosU.y = Math.max(1.2, this.uavPosU.y - dt * 1.0);
        }
        this.uavRig.group.rotation.z *= Math.max(0, 1 - dt * 5);
        this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 5);
      } else if (fs === 'ATTI') {
        this.jammerUavOverride = true;
        this.attiDriftSeed += dt;
        const radialDist = Math.hypot(this.uavPosU.x, this.uavPosU.z);
        const gustScale = radialDist > 115 ? -0.45 : 1.0;
        const windX = (1.45 + Math.sin(this.attiDriftSeed * 1.7) * 0.9) * gustScale;
        const windZ = (0.85 + Math.cos(this.attiDriftSeed * 1.3) * 0.95) * gustScale;
        this.uavPosU.x += windX * dt;
        this.uavPosU.z += windZ * dt;
        const targetAttiAltU = 5.5 + Math.sin(this.attiDriftSeed * 1.9) * 0.85;
        this.uavPosU.y += (targetAttiAltU - this.uavPosU.y) * Math.min(1, dt * 1.8);
        this.uavRig.group.rotation.z = Math.sin(this.attiDriftSeed * 5) * 0.24;
        this.uavRig.group.rotation.x = Math.cos(this.attiDriftSeed * 4.2) * 0.2;
      } else if (fs === 'SPOOFED_REDIRECT') {
        this.jammerUavOverride = true;
        // GNSS Spoofing hijacks navigation smoothly toward Safe Zone Landing Pad
        const dx = this.safeZonePadGroup.position.x - this.uavPosU.x;
        const dz = this.safeZonePadGroup.position.z - this.uavPosU.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.2) {
          const spd = 2.9;
          this.uavPosU.x += (dx / dist) * spd * dt;
          this.uavPosU.z += (dz / dist) * spd * dt;
          this.uavPosU.y += (5.2 - this.uavPosU.y) * Math.min(1, dt * 1.8);
        } else {
          // Safe controlled descent onto recovery pad
          this.uavPosU.x += dx * Math.min(1, dt * 4);
          this.uavPosU.z += dz * Math.min(1, dt * 4);
          this.uavPosU.y = Math.max(0.45, this.uavPosU.y - dt * 1.45);
        }
        this.uavRig.group.rotation.z *= Math.max(0, 1 - dt * 5);
        this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 5);
      } else if (fs === 'SPOOFED_PUSHBACK') {
        this.jammerUavOverride = true;
        // Earth-cardinal GNSS Spoofing Push-Back: forces UAV strictly along selected N/E/S/W compass vector
        const dir = CARDINAL_DIRECTION_META[cfg.rfJammer.spoofPushDirection] ?? CARDINAL_DIRECTION_META.N;
        const radialDist = Math.hypot(this.uavPosU.x, this.uavPosU.z);
        if (radialDist < 145) {
          const pushSpd = 3.5;
          this.uavPosU.x += dir.vecX * pushSpd * dt;
          this.uavPosU.z += dir.vecZ * pushSpd * dt;
          this.uavPosU.y += (8.0 - this.uavPosU.y) * Math.min(1, dt * 1.5);
          this.uavRig.group.rotation.x += (-0.14 - this.uavRig.group.rotation.x) * Math.min(1, dt * 5);
        } else {
          this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 5);
        }
        this.uavRig.group.rotation.z *= Math.max(0, 1 - dt * 5);
      } else if (fs === 'TAKEOVER_CONTROL') {
        this.jammerUavOverride = true;
        const cmd = cfg.rfJammer.takeoverCommand;
        if (cmd === 'hover') {
          // Stabilized stationary hover lock
          this.uavPosU.y += Math.sin(this.elapsedSec * 2.5) * 0.04 * dt;
        } else if (cmd === 'escort_safe_zone') {
          const dx = this.safeZonePadGroup.position.x - this.uavPosU.x;
          const dz = this.safeZonePadGroup.position.z - this.uavPosU.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1.0) {
            const spd = 3.5;
            this.uavPosU.x += (dx / dist) * spd * dt;
            this.uavPosU.z += (dz / dist) * spd * dt;
            this.uavPosU.y += (4.8 - this.uavPosU.y) * Math.min(1, dt * 2.2);
          } else {
            this.uavPosU.y = Math.max(0.45, this.uavPosU.y - dt * 1.6);
          }
        } else if (cmd === 'manual_steer') {
          // Operator directly flies the hijacked UAV via manual command sliders
          const tgtXZ = azimuthToXZ(
            cfg.rfJammer.takeoverManualAzDeg,
            cfg.rfJammer.takeoverManualDistM * UNITS_PER_METER
          );
          const tgtY = cfg.rfJammer.takeoverManualAltM * UNITS_PER_METER;
          const damp = 1 - Math.exp(-3.4 * dt);
          this.uavPosU.x += (tgtXZ.x - this.uavPosU.x) * damp;
          this.uavPosU.y += (tgtY - this.uavPosU.y) * damp;
          this.uavPosU.z += (tgtXZ.z - this.uavPosU.z) * damp;
        }
        this.uavRig.group.rotation.z *= Math.max(0, 1 - dt * 6);
        this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 6);
      } else {
        this.jammerUavOverride = false;
        this.uavRig.group.rotation.z *= Math.max(0, 1 - dt * 5);
        this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 5);
      }
    } else {
      this.jammerUavOverride = false;
      const targetBank = cfg.eoIr.targetUavType === 'fixed_wing' ? 0.24 : 0;
      this.uavRig.group.rotation.z += (targetBank - this.uavRig.group.rotation.z) * Math.min(1, dt * 4);
      this.uavRig.group.rotation.x *= Math.max(0, 1 - dt * 5);
    }

    // Apply live position & heading to UAV 3D mesh
    this.uavRig.group.position.copy(this.uavPosU);
    const vx = this.uavPosU.x - this.uavPrevPosU.x;
    const vz = this.uavPosU.z - this.uavPrevPosU.z;
    if (Math.hypot(vx, vz) > 0.002) {
      this.uavRig.group.rotation.y = Math.atan2(-vx, -vz);
    }

    // Update UAV beacon color & ground projection line
    let beaconHex = 0x38bdf8;
    if (cfg.subsystem === 'rf-sensor') {
      beaconHex =
        rfTelem.remoteId.status === 'DECODED'
          ? 0x34d399
          : rfTelem.status === 'DETECTED'
            ? 0x22d3ee
            : rfTelem.status === 'RF_SILENT'
              ? 0xf59e0b
              : 0x64748b;
    } else if (cfg.subsystem === 'aesa-radar') {
      beaconHex =
        aesaTelem.status === 'TRACKING'
          ? 0xef4444
          : aesaTelem.status === 'NLOS_BLOCKED'
            ? 0xf59e0b
            : 0x64748b;
    } else if (cfg.subsystem === 'eo-ir') {
      beaconHex =
        eoIrTelem.status === 'IDENTIFIED'
          ? 0x22c55e
          : eoIrTelem.status === 'RECOGNIZED' || eoIrTelem.status === 'DETECTED'
            ? 0x38bdf8
            : 0xf59e0b;
    } else if (isFusion) {
      beaconHex =
        fusionTelem.phase === 'FUSED_CONFIRMED'
          ? 0x10b981
          : fusionTelem.phase === 'OPTICAL_LOCK'
            ? 0x38bdf8
            : fusionTelem.phase === 'SLEWING'
              ? 0xfacc15
              : fusionTelem.phase === 'CUE_ACQUIRED'
                ? 0xf59e0b
                : 0x64748b;
    } else {
      const fs = jammerTelem.failSafeState;
      beaconHex =
        fs === 'FORCED_LANDING'
          ? 0xef4444
          : fs === 'RTH'
            ? 0xf59e0b
            : fs === 'ATTI' || fs === 'SPOOFED_REDIRECT' || fs === 'SPOOFED_PUSHBACK'
              ? 0xc084fc
              : fs === 'TAKEOVER_CONTROL'
                ? 0x22d3ee
                : 0x10b981;
    }
    this.uavRig.beaconMat.color.setHex(beaconHex);
    this.uavRig.beaconMat.emissive.setHex(beaconHex);

    const dropPos = this.uavDropLine.geometry.attributes.position as THREE.BufferAttribute;
    dropPos.setXYZ(0, this.uavPosU.x, 0.08, this.uavPosU.z);
    dropPos.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
    dropPos.needsUpdate = true;
    this.uavGroundRing.position.set(this.uavPosU.x, 0.08, this.uavPosU.z);
    (this.uavGroundRing.material as THREE.MeshBasicMaterial).color.setHex(beaconHex);

    // 5. Update Active Subsystem Visual Beams & Diagnostic Lines
    if (losCheck.isNLOS && losCheck.hitPoint) {
      this.nlosRayLine.visible = true;
      this.nlosHitMarker.visible = true;
      const nlosAttr = this.nlosRayLine.geometry.attributes.position as THREE.BufferAttribute;
      nlosAttr.setXYZ(0, 0, stationOriginY, 0);
      nlosAttr.setXYZ(1, losCheck.hitPoint.x, losCheck.hitPoint.y, losCheck.hitPoint.z);
      nlosAttr.needsUpdate = true;
      this.nlosHitMarker.position.copy(losCheck.hitPoint);
      this.nlosHitMarker.rotation.y += dt * 3;
    } else {
      this.nlosRayLine.visible = false;
      this.nlosHitMarker.visible = false;
    }

    // Subsystem 1 (and Fusion RF layer): RF Sensor DF Bearing Line + Remote ID Decoded Pilot Geolocation
    const rfVisualActive = cfg.subsystem === 'rf-sensor' || (isFusion && cfg.sensorFusion.enableRF);
    if (rfVisualActive) {
      const rfOx = this.rfSensorRig.group.position.x;
      const rfOz = this.rfSensorRig.group.position.z;
      if (rfTelem.status === 'DETECTED') {
        this.dfBearingLine.visible = true;
        const dfAttr = this.dfBearingLine.geometry.attributes.position as THREE.BufferAttribute;
        dfAttr.setXYZ(0, rfOx, 4.65, rfOz);
        dfAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        dfAttr.needsUpdate = true;
      } else {
        this.dfBearingLine.visible = false;
      }

      const ridDecoded = rfTelem.remoteId.status === 'DECODED';
      this.pilotStationGroup.visible = ridDecoded;
      this.pilotLinkLine.visible = ridDecoded;
      this.remoteIdPilotLine.visible = ridDecoded;
      this.remoteIdPilotRing.visible = ridDecoded;

      if (ridDecoded) {
        const px = this.pilotStationGroup.position.x;
        const pz = this.pilotStationGroup.position.z;

        const ridAttr = this.remoteIdPilotLine.geometry.attributes.position as THREE.BufferAttribute;
        ridAttr.setXYZ(0, rfOx, 4.65, rfOz);
        ridAttr.setXYZ(1, px, 2.2, pz);
        ridAttr.needsUpdate = true;

        const pAttr = this.pilotLinkLine.geometry.attributes.position as THREE.BufferAttribute;
        pAttr.setXYZ(0, px, 3.25, pz);
        pAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        pAttr.needsUpdate = true;
        const linkMat = this.pilotLinkLine.material as THREE.LineBasicMaterial;
        linkMat.color.setHex(0x34d399);
        linkMat.opacity = 0.65;

        const pulse = 1 + 0.22 * Math.sin(this.elapsedSec * 4.5);
        this.remoteIdPilotRing.position.set(px, 0.12, pz);
        this.remoteIdPilotRing.scale.set(pulse, pulse, 1);
      }
    } else {
      this.dfBearingLine.visible = false;
      this.remoteIdPilotLine.visible = false;
      this.remoteIdPilotRing.visible = false;
    }

    // Subsystem 2 (and Fusion Radar layer): AESA Electronic Pencil Beams + Red Tracking Beam
    const aesaVisualActive = cfg.subsystem === 'aesa-radar' || (isFusion && cfg.sensorFusion.enableRadar);
    if (aesaVisualActive) {
      const aesaRangeU = aesaTelem.maxRangeM * UNITS_PER_METER;
      const aesaCfg = cfg.aesaRadar.arrayConfig;
      const maxElevRad = THREE.MathUtils.degToRad(cfg.aesaRadar.maxElevationDeg);

      for (let i = 0; i < this.pencilBeams.length; i++) {
        const beam = this.pencilBeams[i];
        const phase = this.elapsedSec * (3.6 + i * 1.1) + i * 2.1;
        let azDeg: number;
        if (aesaCfg === 'single-120') {
          const halfSpan = Math.max(8, cfg.aesaRadar.sectorSpanDeg / 2 - 3);
          azDeg = cfg.aesaRadar.arrayAzimuthDeg + Math.sin(phase) * halfSpan;
        } else if (aesaCfg === 'rotating-360') {
          azDeg = normalizeAngleDeg(scanAzimuthDeg + Math.sin(phase) * 54);
        } else if (aesaCfg === 'tri-360') {
          // 3 faces at 0°, 120°, 240° — each beam sweeps its assigned 120° face simultaneously
          azDeg = normalizeAngleDeg(i * 120 + Math.sin(phase) * 54);
        } else {
          azDeg = normalizeAngleDeg(this.elapsedSec * (110 + i * 48) + i * 120);
        }
        const elevRad = THREE.MathUtils.clamp(
          (0.12 + 0.8 * (0.5 + 0.5 * Math.sin(phase * 1.7 + i))) * maxElevRad,
          0.05,
          maxElevRad
        );
        const beamLen = aesaRangeU * 0.92;
        const horiz = Math.cos(elevRad) * beamLen;
        const xz = azimuthToXZ(azDeg, horiz);
        this._targetV.set(xz.x, 3.6 + Math.sin(elevRad) * beamLen, xz.z);
        beam.lookAt(this._targetV);
        beam.scale.set(beamLen * 0.5, beamLen * 0.5, beamLen);
      }

      if (aesaTelem.status === 'TRACKING') {
        this.trackingBeamMesh.visible = true;
        this.trackingLockRing.visible = true;
        this._originV.set(0, 3.6, 0);
        const distU = this._originV.distanceTo(this.uavPosU);
        this.trackingBeamMesh.lookAt(this.uavPosU);
        this.trackingBeamMesh.scale.set(1, 1, distU);

        this.trackingLockRing.position.copy(this.uavPosU);
        this.trackingLockRing.lookAt(this.camera.position);
        this.trackingLockRing.rotation.z += dt * 1.8;
      } else {
        this.trackingBeamMesh.visible = false;
        this.trackingLockRing.visible = false;
      }
    }

    // Subsystem 3 (and Fusion EO/IR layer): EO/IR Laser Rangefinder (LRF) Beam
    const eoirVisualActive = cfg.subsystem === 'eo-ir' || (isFusion && cfg.sensorFusion.enableEOIR);
    if (eoirVisualActive && eoIrTelem.lrfMeasuredM !== null) {
      this.eoIrLrfLine.visible = true;
      const lrfAttr = this.eoIrLrfLine.geometry.attributes.position as THREE.BufferAttribute;
      lrfAttr.setXYZ(
        0,
        this.eoIrFrustumPivot.position.x,
        this.eoIrFrustumPivot.position.y,
        this.eoIrFrustumPivot.position.z
      );
      lrfAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
      lrfAttr.needsUpdate = true;
    } else {
      this.eoIrLrfLine.visible = false;
    }

    // Subsystem 5: Sensor Fusion Slew-to-Cue Handoff Link + Fused CEP Track Ring
    if (isFusion) {
      const hasCue =
        cfg.sensorFusion.slewToCueEnabled &&
        cfg.sensorFusion.enableEOIR &&
        fusionTelem.cueSource !== 'NONE';
      if (hasCue) {
        this.fusionCueHandoffLine.visible = true;
        const cueAttr = this.fusionCueHandoffLine.geometry.attributes.position as THREE.BufferAttribute;
        const fromRf =
          fusionTelem.cueSource === 'RF_DF' || fusionTelem.cueSource === 'RF_REMOTE_ID';
        const srcX = fromRf ? this.rfSensorRig.group.position.x : 0;
        const srcY = fromRf ? 4.65 : 3.65;
        const srcZ = fromRf ? this.rfSensorRig.group.position.z : 0;
        const eoX = this.eoIrFrustumPivot.position.x;
        const eoY = this.eoIrFrustumPivot.position.y;
        const eoZ = this.eoIrFrustumPivot.position.z;
        cueAttr.setXYZ(0, srcX, srcY, srcZ);
        cueAttr.setXYZ(1, (srcX + eoX) * 0.5, Math.max(srcY, eoY) + 1.5, (srcZ + eoZ) * 0.5);
        cueAttr.setXYZ(2, eoX, eoY, eoZ);
        cueAttr.needsUpdate = true;
        const cueMat = this.fusionCueHandoffLine.material as THREE.LineBasicMaterial;
        cueMat.color.setHex(fusionTelem.phase === 'FUSED_CONFIRMED' ? 0x34d399 : 0xfacc15);
        cueMat.opacity = 0.6 + 0.35 * Math.abs(Math.sin(this.elapsedSec * 7));
      } else {
        this.fusionCueHandoffLine.visible = false;
      }

      if (fusionTelem.activeSensorCount > 0) {
        this.fusionTrackRing.visible = true;
        this.fusionTrackRing.position.copy(this.uavPosU);
        this.fusionTrackRing.lookAt(this.camera.position);
        this.fusionTrackRing.rotation.z = this.elapsedSec * (fusionTelem.phase === 'FUSED_CONFIRMED' ? 0.9 : 2.1);
        const cepScale = THREE.MathUtils.clamp(fusionTelem.cepErrorM / 12, 0.72, 2.4);
        this.fusionTrackRing.scale.set(cepScale, cepScale, 1);
        (this.fusionTrackRing.material as THREE.MeshBasicMaterial).color.setHex(
          fusionTelem.phase === 'FUSED_CONFIRMED'
            ? 0x10b981
            : fusionTelem.phase === 'OPTICAL_LOCK'
              ? 0x38bdf8
              : 0xfacc15
        );
      } else {
        this.fusionTrackRing.visible = false;
      }
    } else {
      this.fusionCueHandoffLine.visible = false;
      this.fusionTrackRing.visible = false;
    }

    // Subsystem 4: Pilot Link, Cyber Command Link, Spoofing Guide & Wave Rings
    if (cfg.subsystem === 'rf-jammer') {
      this.pilotStationGroup.visible = !isAutonomousSilent;
      this.pilotLinkLine.visible = !isAutonomousSilent;

      const pAttr = this.pilotLinkLine.geometry.attributes.position as THREE.BufferAttribute;
      pAttr.setXYZ(0, this.pilotStationGroup.position.x, 3.25, this.pilotStationGroup.position.z);
      pAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
      pAttr.needsUpdate = true;

      const linkMat = this.pilotLinkLine.material as THREE.LineBasicMaterial;
      const rcBroken =
        jammerTelem.failSafeState === 'RTH' ||
        jammerTelem.failSafeState === 'FORCED_LANDING' ||
        jammerTelem.failSafeState === 'TAKEOVER_CONTROL';
      linkMat.color.setHex(rcBroken ? 0xef4444 : 0x10b981);
      linkMat.opacity =
        jammerTelem.failSafeState === 'TAKEOVER_CONTROL'
          ? 0.22
          : rcBroken
            ? 0.35 + 0.3 * Math.abs(Math.sin(this.elapsedSec * 14))
            : 0.85;

      // Cyber Takeover Command Beam (Station -> Hijacked UAV)
      if (
        cfg.rfJammer.countermeasureMode === 'takeover' &&
        (jammerTelem.takeoverPhase === 'INJECTING' || jammerTelem.takeoverPhase === 'HIJACKED')
      ) {
        this.cyberCommandLine.visible = true;
        const cAttr = this.cyberCommandLine.geometry.attributes.position as THREE.BufferAttribute;
        cAttr.setXYZ(0, 0, 3.83, 0);
        cAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        cAttr.needsUpdate = true;
        (this.cyberCommandLine.material as THREE.LineBasicMaterial).color.setHex(
          jammerTelem.takeoverPhase === 'HIJACKED' ? 0x22d3ee : 0x818cf8
        );
      } else {
        this.cyberCommandLine.visible = false;
      }

      // Spoofing / Escort Guidance Trajectory Line (UAV -> Safe Recovery Zone Pad OR Earth Cardinal Push Vector)
      const showSafeGuide =
        jammerTelem.failSafeState === 'SPOOFED_REDIRECT' ||
        (jammerTelem.failSafeState === 'TAKEOVER_CONTROL' &&
          cfg.rfJammer.takeoverCommand === 'escort_safe_zone');
      const showPushGuide = jammerTelem.failSafeState === 'SPOOFED_PUSHBACK';

      if (showSafeGuide) {
        this.spoofGuideLine.visible = true;
        const gAttr = this.spoofGuideLine.geometry.attributes.position as THREE.BufferAttribute;
        gAttr.setXYZ(0, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        gAttr.setXYZ(1, this.safeZonePadGroup.position.x, 0.3, this.safeZonePadGroup.position.z);
        gAttr.needsUpdate = true;
      } else if (showPushGuide) {
        this.spoofGuideLine.visible = true;
        const dir = CARDINAL_DIRECTION_META[cfg.rfJammer.spoofPushDirection] ?? CARDINAL_DIRECTION_META.N;
        const gAttr = this.spoofGuideLine.geometry.attributes.position as THREE.BufferAttribute;
        gAttr.setXYZ(0, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        gAttr.setXYZ(
          1,
          this.uavPosU.x + dir.vecX * 22,
          this.uavPosU.y,
          this.uavPosU.z + dir.vecZ * 22
        );
        gAttr.needsUpdate = true;
      } else {
        this.spoofGuideLine.visible = false;
      }

      // Propagating electromagnetic wave pulses inside Directional Beam
      const jamRangeU = jammerTelem.effectiveRangeM * UNITS_PER_METER;
      const showWaves = cfg.rfJammer.txEnabled && cfg.rfJammer.antennaType === 'directional';
      const waveSpeed =
        cfg.rfJammer.countermeasureMode === 'takeover'
          ? 1.75
          : cfg.rfJammer.countermeasureMode === 'gnss_spoofing'
            ? 0.95
            : cfg.rfJammer.waveform === 'smart_hopping'
              ? 1.55
              : cfg.rfJammer.waveform === 'sweeping'
                ? 1.1
                : 0.78;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(jamBeamHalfDeg));
      for (let i = 0; i < this.jammerWaveRings.length; i++) {
        const ring = this.jammerWaveRings[i];
        ring.visible = showWaves;
        if (showWaves) {
          const t = (this.elapsedSec * waveSpeed + i / this.jammerWaveRings.length) % 1;
          const dist = Math.max(1.2, t * jamRangeU);
          ring.position.set(0, 0, -dist);
          const r = dist * tanHalf * 0.92;
          ring.scale.set(r, r, 1);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.65;
        }
      }
    }

    // 5B. Update UAV Swarm Follower Kinematics, AESA Channel Allocation & Multi-Target Jamming
    const swarmBaseOrbitM =
      cfg.subsystem === 'rf-sensor'
        ? cfg.rfSensor.uavOrbitDistanceM
        : cfg.subsystem === 'aesa-radar'
          ? cfg.aesaRadar.uavOrbitDistanceM
          : cfg.subsystem === 'eo-ir'
            ? cfg.eoIr.uavOrbitDistanceM
            : isFusion
              ? cfg.sensorFusion.uavOrbitDistanceM
              : 430;
    const swarmBaseAltM =
      cfg.subsystem === 'rf-sensor'
        ? cfg.rfSensor.uavAltitudeM
        : cfg.subsystem === 'aesa-radar'
          ? cfg.aesaRadar.uavAltitudeM
          : cfg.subsystem === 'eo-ir'
            ? cfg.eoIr.uavAltitudeM
            : isFusion
              ? cfg.sensorFusion.uavAltitudeM
              : 95;
    const swarmBaseRadiusU = swarmBaseOrbitM * UNITS_PER_METER;
    const swarmBaseAltU = swarmBaseAltM * UNITS_PER_METER;

    let swarmSummary: SwarmSummaryTelemetry = {
      enabled: false,
      totalCount: 0,
      detectedCount: 0,
      lockedCount: 0,
      queuedOverflowCount: 0,
      radarMaxChannels: cfg.swarm.radarMaxChannels,
      channelUtilizationPct: 0,
      rfDetectedCount: 0,
      remoteIdDecodedCount: 0,
      suppressedCount: 0,
      unsuppressedThreatCount: 0,
      activeJamTargetId: null,
      targets: [],
    };

    if (swarmEnabled) {
      this.swarmGroup.visible = true;
      const swarmInputs: SwarmDroneEvalInput[] = [
        {
          id: 'SWM-01',
          posMeters: uavPosMeters,
          speedMs: uavSpeedMs,
          headingDeg: uavHeadingDeg,
          isNLOS: losCheck.isNLOS,
          takeoverProgressPct: this.takeoverProgressPct,
        },
      ];

      const activeFollowers = swarmCount - 1;
      for (let k = 0; k < this.swarmAgents.length; k++) {
        const agent = this.swarmAgents[k];
        const active = k < activeFollowers;
        agent.rig.group.visible = active;
        agent.dropLine.visible = active;
        agent.groundRing.visible = active;
        if (!active) {
          agent.trackBeam.visible = false;
          agent.trackRing.visible = false;
          agent.queueRing.visible = false;
          agent.jamBeamLine.visible = false;
          agent.dfLine.visible = false;
          continue;
        }

        for (let r = 0; r < agent.rig.rotors.length; r++) {
          agent.rig.rotors[r].rotation.y += dt * (r % 2 === 0 ? 42 : -42);
        }

        agent.prevPosU.copy(agent.posU);
        const fLos = this.checkUrbanLOS(stationOriginY, agent.posU);
        const fPosMeters = {
          x: agent.posU.x * METERS_PER_UNIT,
          y: agent.posU.y * METERS_PER_UNIT,
          z: agent.posU.z * METERS_PER_UNIT,
        };

        // Advance Cyber Takeover handshake per swarm drone if active
        if (
          !isAutonomousSilent &&
          cfg.subsystem === 'rf-jammer' &&
          cfg.rfJammer.countermeasureMode === 'takeover' &&
          cfg.rfJammer.txEnabled
        ) {
          const fJamRangeM = getRFJammerMetrics(cfg.rfJammer).effectiveRangeM;
          const fDistM = Math.hypot(fPosMeters.x, fPosMeters.y, fPosMeters.z);
          const fAzRad = THREE.MathUtils.degToRad(xzToAzimuthDeg(agent.posU.x, agent.posU.z));
          const fHorizU = Math.max(0.5, Math.hypot(agent.posU.x, agent.posU.z));
          const fElRad = Math.atan2(agent.posU.y - 3.83, fHorizU);
          const fCosErr = THREE.MathUtils.clamp(
            Math.cos(fElRad) * Math.cos(aimElRad) * Math.cos(fAzRad - aimAzRad) +
              Math.sin(fElRad) * Math.sin(aimElRad),
            -1,
            1
          );
          const fAimErr = THREE.MathUtils.radToDeg(Math.acos(fCosErr));
          const fAimed = cfg.rfJammer.antennaType === 'omni' || fAimErr <= jamBeamHalfDeg;
          if (!fLos.isNLOS && fAimed && fDistM <= fJamRangeM) {
            agent.takeoverPct = Math.min(100, agent.takeoverPct + dt * 48);
          } else if (agent.takeoverPct < 100) {
            agent.takeoverPct = Math.max(0, agent.takeoverPct - dt * 28);
          }
        } else {
          agent.takeoverPct = 0;
        }

        const fJam = computeRFJammerPhysics(
          cfg.rfJammer,
          fPosMeters,
          pilotPosMeters,
          this.jammerCurrentAimAzDeg,
          fLos.isNLOS,
          sweepPhase,
          agent.takeoverPct,
          cfg.rfSensor.uavFlightMode,
          this.jammerCurrentAimElevDeg
        );

        // Execute soft-kill countermeasure motion OR formation patrol
        if (cfg.subsystem === 'rf-jammer' && fJam.failSafeState !== 'NORMAL') {
          agent.jamOverride = true;
          const fs = fJam.failSafeState;
          if (fs === 'FORCED_LANDING') {
            agent.posU.y = Math.max(0.35, agent.posU.y - dt * 1.7);
            agent.rig.group.rotation.z =
              agent.posU.y <= 0.38 ? 0 : Math.sin(this.elapsedSec * 8 + k) * 0.08;
          } else if (fs === 'RTH') {
            const dx = this.pilotStationGroup.position.x - agent.posU.x;
            const dz = this.pilotStationGroup.position.z - agent.posU.z;
            const d = Math.hypot(dx, dz);
            if (d > 2.2) {
              agent.posU.x += (dx / d) * 2.5 * dt;
              agent.posU.z += (dz / d) * 2.5 * dt;
              agent.posU.y += (5.8 + (k % 3) * 0.5 - agent.posU.y) * Math.min(1, dt * 1.5);
            } else {
              agent.posU.y = Math.max(1.2, agent.posU.y - dt * 1.0);
            }
            agent.rig.group.rotation.z *= Math.max(0, 1 - dt * 5);
          } else if (fs === 'ATTI') {
            agent.driftSeed += dt;
            const radialD = Math.hypot(agent.posU.x, agent.posU.z);
            const gustScale = radialD > 115 ? -0.45 : 1.0;
            agent.posU.x += (1.3 + Math.sin(agent.driftSeed * 1.8) * 0.8) * gustScale * dt;
            agent.posU.z += (0.7 + Math.cos(agent.driftSeed * 1.4) * 0.8) * gustScale * dt;
            const targetAttiY = 5.4 + (k % 3) * 0.45 + Math.sin(agent.driftSeed * 1.8 + k) * 0.65;
            agent.posU.y += (targetAttiY - agent.posU.y) * Math.min(1, dt * 1.8);
            agent.rig.group.rotation.z = Math.sin(agent.driftSeed * 5) * 0.22;
          } else if (fs === 'SPOOFED_REDIRECT' || (fs === 'TAKEOVER_CONTROL' && cfg.rfJammer.takeoverCommand === 'escort_safe_zone')) {
            const dx = this.safeZonePadGroup.position.x - agent.posU.x;
            const dz = this.safeZonePadGroup.position.z - agent.posU.z;
            const d = Math.hypot(dx, dz);
            if (d > 1.5) {
              agent.posU.x += (dx / d) * 3.0 * dt;
              agent.posU.z += (dz / d) * 3.0 * dt;
              agent.posU.y += (5.0 - agent.posU.y) * Math.min(1, dt * 1.6);
            } else {
              agent.posU.y = Math.max(0.45, agent.posU.y - dt * 1.4);
            }
          } else if (fs === 'SPOOFED_PUSHBACK') {
            const dir = CARDINAL_DIRECTION_META[cfg.rfJammer.spoofPushDirection] ?? CARDINAL_DIRECTION_META.N;
            if (Math.hypot(agent.posU.x, agent.posU.z) < 145) {
              agent.posU.x += dir.vecX * 3.4 * dt;
              agent.posU.z += dir.vecZ * 3.4 * dt;
            }
          }
        } else {
          agent.jamOverride = false;
          const target = getSwarmDroneTargetPosU(
            k + 1,
            swarmCount,
            cfg.swarm.formation,
            swarmBaseRadiusU,
            swarmBaseAltU,
            this.uavOrbitAngleRad,
            this.elapsedSec
          );
          const dk = 1 - Math.exp(-4.5 * dt);
          agent.posU.x += (target.x - agent.posU.x) * dk;
          agent.posU.y += (target.y - agent.posU.y) * dk;
          agent.posU.z += (target.z - agent.posU.z) * dk;
          agent.rig.group.rotation.z *= Math.max(0, 1 - dt * 5);
        }

        agent.rig.group.position.copy(agent.posU);
        const fvx = agent.posU.x - agent.prevPosU.x;
        const fvz = agent.posU.z - agent.prevPosU.z;
        if (Math.hypot(fvx, fvz) > 0.002) {
          agent.rig.group.rotation.y = Math.atan2(-fvx, -fvz);
        }

        const fDropAttr = agent.dropLine.geometry.attributes.position as THREE.BufferAttribute;
        fDropAttr.setXYZ(0, agent.posU.x, 0.08, agent.posU.z);
        fDropAttr.setXYZ(1, agent.posU.x, agent.posU.y, agent.posU.z);
        fDropAttr.needsUpdate = true;
        agent.groundRing.position.set(agent.posU.x, 0.08, agent.posU.z);

        const fSpeedMs = Math.min(
          35,
          (agent.posU.distanceTo(agent.prevPosU) * METERS_PER_UNIT) / Math.max(0.001, dt)
        );
        const fHeadingDeg =
          Math.hypot(fvx, fvz) > 0.0005
            ? xzToAzimuthDeg(fvx, fvz)
            : normalizeAngleDeg(xzToAzimuthDeg(agent.posU.x, agent.posU.z) + 90);
        swarmInputs.push({
          id: `SWM-${String(k + 2).padStart(2, '0')}`,
          posMeters: {
            x: agent.posU.x * METERS_PER_UNIT,
            y: agent.posU.y * METERS_PER_UNIT,
            z: agent.posU.z * METERS_PER_UNIT,
          },
          speedMs: fSpeedMs,
          headingDeg: fHeadingDeg,
          isNLOS: fLos.isNLOS,
          takeoverProgressPct: agent.takeoverPct,
        });
      }

      swarmSummary = computeSwarmSummary(
        cfg.swarm,
        swarmInputs,
        cfg.aesaRadar,
        scanAzimuthDeg,
        cfg.rfJammer,
        pilotPosMeters,
        this.jammerCurrentAimAzDeg,
        sweepPhase,
        cfg.rfSensor,
        cfg.coords,
        cfg.eoIr.targetUavType,
        activeJamTargetId,
        this.jammerCurrentAimElevDeg
      );

      // Keep Pilot locator & emerald Remote ID ground link visible if ANY swarm UAV has Remote ID decoded
      if (rfVisualActive && swarmSummary.remoteIdDecodedCount > 0) {
        const px = this.pilotStationGroup.position.x;
        const pz = this.pilotStationGroup.position.z;
        const rfOx = this.rfSensorRig.group.position.x;
        const rfOz = this.rfSensorRig.group.position.z;
        this.pilotStationGroup.visible = true;
        this.pilotLinkLine.visible = true;
        this.remoteIdPilotLine.visible = true;
        this.remoteIdPilotRing.visible = true;

        const ridAttr = this.remoteIdPilotLine.geometry.attributes.position as THREE.BufferAttribute;
        ridAttr.setXYZ(0, rfOx, 4.65, rfOz);
        ridAttr.setXYZ(1, px, 2.2, pz);
        ridAttr.needsUpdate = true;

        const pAttr = this.pilotLinkLine.geometry.attributes.position as THREE.BufferAttribute;
        pAttr.setXYZ(0, px, 3.25, pz);
        pAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
        pAttr.needsUpdate = true;

        const pulse = 1 + 0.22 * Math.sin(this.elapsedSec * 4.5);
        this.remoteIdPilotRing.position.set(px, 0.12, pz);
        this.remoteIdPilotRing.scale.set(pulse, pulse, 1);
      }

      // Apply AESA Channel Allocation & Jammer Engagement visuals to Lead + Followers
      const leadTarget = swarmSummary.targets[0];
      if (leadTarget) {
        if (aesaVisualActive) {
          if (leadTarget.radarChannelState === 'LOCKED') {
            this.trackingBeamMesh.visible = true;
            this.trackingLockRing.visible = true;
            this.leadQueueRing.visible = false;
          } else if (leadTarget.radarChannelState === 'SATURATED_QUEUE') {
            this.trackingBeamMesh.visible = false;
            this.trackingLockRing.visible = false;
            this.leadQueueRing.visible = true;
            this.leadQueueRing.position.copy(this.uavPosU);
            this.leadQueueRing.lookAt(this.camera.position);
            this.leadQueueRing.rotation.z = this.elapsedSec * 2.2;
          } else {
            this.trackingBeamMesh.visible = false;
            this.trackingLockRing.visible = false;
            this.leadQueueRing.visible = false;
          }
        } else {
          this.leadQueueRing.visible = false;
        }

        if (cfg.subsystem === 'rf-jammer' && leadTarget.jammerEffective) {
          this.leadJamBeamLine.visible = true;
          const ljAttr = this.leadJamBeamLine.geometry.attributes.position as THREE.BufferAttribute;
          ljAttr.setXYZ(0, 0, 3.83, 0);
          ljAttr.setXYZ(1, this.uavPosU.x, this.uavPosU.y, this.uavPosU.z);
          ljAttr.needsUpdate = true;
          (this.leadJamBeamLine.material as THREE.LineBasicMaterial).color.setHex(
            leadTarget.failSafeState === 'TAKEOVER_CONTROL'
              ? 0x22d3ee
              : leadTarget.failSafeState === 'SPOOFED_REDIRECT' ||
                  leadTarget.failSafeState === 'SPOOFED_PUSHBACK'
                ? 0xc084fc
                : 0xf97316
          );
        } else {
          this.leadJamBeamLine.visible = false;
        }
      }

      for (let k = 0; k < activeFollowers; k++) {
        const agent = this.swarmAgents[k];
        const tInfo = swarmSummary.targets[k + 1];
        if (!tInfo) continue;

        let fHex = 0x64748b;
        if (aesaVisualActive) {
          fHex =
            tInfo.radarChannelState === 'LOCKED'
              ? 0xef4444
              : tInfo.radarChannelState === 'SATURATED_QUEUE'
                ? 0xf59e0b
                : 0x64748b;
        } else if (cfg.subsystem === 'rf-jammer') {
          fHex =
            tInfo.failSafeState === 'TAKEOVER_CONTROL'
              ? 0x22d3ee
              : tInfo.failSafeState === 'SPOOFED_REDIRECT' ||
                  tInfo.failSafeState === 'SPOOFED_PUSHBACK' ||
                  tInfo.failSafeState === 'ATTI'
                ? 0xc084fc
                : tInfo.failSafeState === 'RTH' || tInfo.failSafeState === 'FORCED_LANDING'
                  ? 0xf59e0b
                  : 0xef4444;
        } else if (rfVisualActive) {
          fHex =
            tInfo.remoteIdStatus === 'DECODED'
              ? 0x34d399
              : tInfo.rfStatus === 'DETECTED'
                ? 0x22d3ee
                : tInfo.rfStatus === 'RF_SILENT'
                  ? 0xf59e0b
                  : 0x64748b;
        } else {
          fHex = isAutonomousSilent ? 0xf59e0b : 0x38bdf8;
        }
        agent.rig.beaconMat.color.setHex(fHex);
        agent.rig.beaconMat.emissive.setHex(fHex);
        (agent.groundRing.material as THREE.MeshBasicMaterial).color.setHex(fHex);
        (agent.dropLine.material as THREE.LineBasicMaterial).color.setHex(fHex);

        if (rfVisualActive && tInfo.rfStatus === 'DETECTED') {
          agent.dfLine.visible = true;
          const dfPos = agent.dfLine.geometry.attributes.position as THREE.BufferAttribute;
          dfPos.setXYZ(0, this.rfSensorRig.group.position.x, 4.65, this.rfSensorRig.group.position.z);
          dfPos.setXYZ(1, agent.posU.x, agent.posU.y, agent.posU.z);
          dfPos.needsUpdate = true;
          (agent.dfLine.material as THREE.LineBasicMaterial).color.setHex(
            tInfo.remoteIdStatus === 'DECODED' ? 0x34d399 : 0x22d3ee
          );
        } else {
          agent.dfLine.visible = false;
        }

        if (aesaVisualActive && tInfo.radarChannelState === 'LOCKED') {
          agent.trackBeam.visible = true;
          agent.trackRing.visible = true;
          agent.queueRing.visible = false;
          this._originV.set(0, 3.6, 0);
          const dU = this._originV.distanceTo(agent.posU);
          agent.trackBeam.lookAt(agent.posU);
          agent.trackBeam.scale.set(1, 1, dU);
          agent.trackRing.position.copy(agent.posU);
          agent.trackRing.lookAt(this.camera.position);
          agent.trackRing.rotation.z = this.elapsedSec * 1.9 + k;
        } else if (aesaVisualActive && tInfo.radarChannelState === 'SATURATED_QUEUE') {
          agent.trackBeam.visible = false;
          agent.trackRing.visible = false;
          agent.queueRing.visible = true;
          agent.queueRing.position.copy(agent.posU);
          agent.queueRing.lookAt(this.camera.position);
          agent.queueRing.rotation.z = this.elapsedSec * 2.4 + k;
        } else {
          agent.trackBeam.visible = false;
          agent.trackRing.visible = false;
          agent.queueRing.visible = false;
        }

        if (cfg.subsystem === 'rf-jammer' && tInfo.jammerEffective) {
          agent.jamBeamLine.visible = true;
          const jAttr = agent.jamBeamLine.geometry.attributes.position as THREE.BufferAttribute;
          jAttr.setXYZ(0, 0, 3.83, 0);
          jAttr.setXYZ(1, agent.posU.x, agent.posU.y, agent.posU.z);
          jAttr.needsUpdate = true;
          (agent.jamBeamLine.material as THREE.LineBasicMaterial).color.setHex(
            tInfo.failSafeState === 'TAKEOVER_CONTROL'
              ? 0x22d3ee
              : tInfo.failSafeState === 'SPOOFED_REDIRECT' ||
                  tInfo.failSafeState === 'SPOOFED_PUSHBACK'
                ? 0xc084fc
                : 0xf97316
          );
        } else {
          agent.jamBeamLine.visible = false;
        }
      }
    } else {
      this.swarmGroup.visible = false;
      this.leadQueueRing.visible = false;
      this.leadJamBeamLine.visible = false;
    }

    // 6. Emit throttled telemetry (~16 Hz) to React HUD & Leaflet Mini-Map
    const now = performance.now();
    if (now - this.lastTelemetryEmitMs > 60) {
      this.lastTelemetryEmitMs = now;
      const activeRadiusM =
        cfg.subsystem === 'rf-sensor'
          ? rfTelem.maxRangeM
          : cfg.subsystem === 'aesa-radar'
            ? aesaTelem.maxRangeM
            : cfg.subsystem === 'eo-ir'
              ? eoIrTelem.maxIdentificationRangeM
              : isFusion
                ? fusionTelem.activeMaxRangeM
                : jammerTelem.effectiveRangeM;

      this.onTelemetry({
        subsystem: cfg.subsystem,
        activeRadiusM,
        uavRelMeters: uavPosMeters,
        pilotRelMeters: pilotPosMeters,
        rfSensor: rfTelem,
        aesaRadar: aesaTelem,
        eoIr: eoIrTelem,
        rfJammer: jammerTelem,
        sensorFusion: fusionTelem,
        swarm: swarmSummary,
      });
    }
  }

  /* ==========================================================================
   * RENDER LOOP WITH SOFTWARE-WEBGL AFTERDRAW PACING
   * ========================================================================== */

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTimeMs) / 1000));
      this.lastTimeMs = now;

      this.controls.update();
      this.updateSimulation(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  private stopLoop() {
    if (this.isSoftwareGl) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
  }

  private handleResize() {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /* ==========================================================================
   * COMPLETE WEBGL RESOURCE DISPOSAL
   * ========================================================================== */

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    this.stopLoop();

    // Kill any active GSAP tweens referencing scene objects
    gsap.killTweensOf(this.camera.position);
    gsap.killTweensOf(this.controls.target);
    gsap.killTweensOf(this.rfDomeGroup.scale);
    gsap.killTweensOf(this.rfDomeGroup.rotation);
    gsap.killTweensOf(this.aesaDomeGroup.scale);
    gsap.killTweensOf(this.aesaDomeGroup.rotation);
    gsap.killTweensOf(this.jammerDomeGroup.scale);
    gsap.killTweensOf(this.jammerDirConeMesh.scale);
    gsap.killTweensOf(this.jammerDirWireMesh.scale);
    gsap.killTweensOf(this.eoIrFrustumFill.scale);
    gsap.killTweensOf(this.eoIrFrustumEdges.scale);
    gsap.killTweensOf(this.pilotStationGroup.position);
    gsap.killTweensOf(this.safeZonePadGroup.position);
    gsap.killTweensOf(this.rfSensorRig.sectorPanelPivot.rotation);
    gsap.killTweensOf(this.aesaRadarRig.singleFaceGroup.rotation);
    gsap.killTweensOf(this.aesaRadarRig.singleFaceTiltGroup.rotation);
    gsap.killTweensOf(this.rfJammerRig.emitterGlowMat);
    this.urbanGroup.children.forEach((c) => gsap.killTweensOf(c.scale));

    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);
    this.controls.removeEventListener('start', this.boundControlsStart);
    this.controls.dispose();

    // Traverse and dispose every geometry, material, and texture
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    this.scene.traverse((obj) => {
      const meshLike = obj as THREE.Mesh | THREE.Line;
      if (meshLike.geometry && !disposedGeos.has(meshLike.geometry)) {
        meshLike.geometry.dispose();
        disposedGeos.add(meshLike.geometry);
      }
      if (meshLike.material) {
        const mats = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material];
        for (const m of mats) {
          if (!disposedMats.has(m)) {
            const stdMat = m as THREE.MeshStandardMaterial;
            if (stdMat.map && !disposedTexs.has(stdMat.map)) {
              stdMat.map.dispose();
              disposedTexs.add(stdMat.map);
            }
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    });

    if (this.currentMapTexture && !disposedTexs.has(this.currentMapTexture)) {
      this.currentMapTexture.dispose();
    }
    if (this.fallbackTerrainTex && !disposedTexs.has(this.fallbackTerrainTex)) {
      this.fallbackTerrainTex.dispose();
    }
    if (this.aesaPanelTexture && !disposedTexs.has(this.aesaPanelTexture)) {
      this.aesaPanelTexture.dispose();
    }
    if (this.facadeTexture && !disposedTexs.has(this.facadeTexture)) {
      this.facadeTexture.dispose();
    }
    if (this.contactShadowTex && !disposedTexs.has(this.contactShadowTex)) {
      this.contactShadowTex.dispose();
    }
    if (this.envTexture) {
      this.envTexture.dispose();
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
