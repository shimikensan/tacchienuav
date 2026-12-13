import * as THREE from 'three';
import type { UAVTargetType } from '../types/cuas';

/* ============================================================================
 * PROCEDURAL CANVAS TEXTURES (ZERO EXTERNAL FILE DEPENDENCIES)
 * ============================================================================ */

export function createTacticalFallbackTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep tactical slate base
  ctx.fillStyle = '#09111f';
  ctx.fillRect(0, 0, size, size);

  // Subtle topographic elevation contours
  ctx.strokeStyle = 'rgba(30, 58, 95, 0.35)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    const cx = size * (0.2 + ((i * 37) % 60) / 100);
    const cy = size * (0.2 + ((i * 53) % 60) / 100);
    const rx = 70 + (i % 5) * 48;
    const ry = 50 + ((i + 2) % 4) * 44;
    ctx.ellipse(cx, cy, rx, ry, (i * Math.PI) / 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Simulated arterial street grid
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.38)';
  ctx.lineWidth = 1;
  const minorStep = 32;
  for (let p = 0; p <= size; p += minorStep) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major UTM sector grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1.6;
  const majorStep = 128;
  for (let p = 0; p <= size; p += majorStep) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Subtle radial vignette
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.55);
  grad.addColorStop(0, 'rgba(14, 165, 233, 0.06)');
  grad.addColorStop(1, 'rgba(6, 11, 20, 0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createAESAPanelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#141d2b';
  ctx.fillRect(0, 0, size, size);

  // Protective outer bezel
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  // T/R (Transmit/Receive) phased array micro-element grid (16 x 16)
  const pad = 32;
  const cols = 16;
  const rows = 16;
  const cellW = (size - pad * 2) / cols;
  const cellH = (size - pad * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * cellW;
      const y = pad + r * cellH;
      // Sub-module substrate
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1e293b' : '#1a2536';
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      // Gold/copper patch dipole element
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + cellW * 0.28, y + cellH * 0.28, cellW * 0.44, cellH * 0.44);
      // Active emerald micro-dot highlight
      ctx.fillStyle = '#10b981';
      ctx.fillRect(x + cellW * 0.44, y + cellH * 0.44, cellW * 0.12, cellH * 0.12);
    }
  }

  // Quadrant divider lines
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size / 2, pad);
  ctx.lineTo(size / 2, size - pad);
  ctx.moveTo(pad, size / 2);
  ctx.lineTo(size - pad, size / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createBuildingFacadeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#141e30';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete horizontal floor bands
  const floors = 16;
  const cols = 6;
  const rowH = h / floors;
  const colW = w / cols;

  for (let f = 0; f < floors; f++) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, f * rowH, w, 4);
    for (let c = 0; c < cols; c++) {
      const hash = Math.sin((f + 1) * 19.7 + (c + 1) * 43.3) * 10000;
      const frac = hash - Math.floor(hash);
      if (frac > 0.62) {
        ctx.fillStyle = frac > 0.88 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(148, 163, 184, 0.22)';
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      }
      ctx.fillRect(c * colW + 6, f * rowH + 8, colW - 12, rowH - 14);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ============================================================================
 * PARAMETRIC 3D COVERAGE DOME / SECTOR GEOMETRY WITH CONE OF SILENCE
 * ============================================================================ */

function mergePositionGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const g of geometries) {
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    totalIndices += g.index ? g.index.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vertOffset = 0;
  let idxOffset = 0;

  for (const g of geometries) {
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const dst = (vertOffset + i) * 3;
      positions[dst] = pos.getX(i);
      positions[dst + 1] = pos.getY(i);
      positions[dst + 2] = pos.getZ(i);
    }

    if (g.index) {
      const srcIdx = g.index;
      for (let i = 0; i < srcIdx.count; i++) {
        indices[idxOffset + i] = srcIdx.getX(i) + vertOffset;
      }
      idxOffset += srcIdx.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[idxOffset + i] = vertOffset + i;
      }
      idxOffset += pos.count;
    }

    vertOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeVertexNormals();
  return merged;
}

function buildSectorRadialWallGeometry(
  phiEdge: number,
  flattenY: number,
  radialSegs: number,
  thetaSegs: number,
  flipWinding: boolean,
  thetaStart = 0
): THREE.BufferGeometry {
  const cosPhi = Math.cos(phiEdge);
  const sinPhi = Math.sin(phiEdge);
  const thetaSpan = Math.PI / 2 - thetaStart;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri <= radialSegs; ri++) {
    const r = ri / radialSegs;
    for (let ti = 0; ti <= thetaSegs; ti++) {
      const theta = thetaStart + (ti / thetaSegs) * thetaSpan;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      positions.push(
        -r * cosPhi * sinT,
        r * cosT * flattenY,
        r * sinPhi * sinT
      );
    }
  }

  const stride = thetaSegs + 1;
  for (let ri = 0; ri < radialSegs; ri++) {
    for (let ti = 0; ti < thetaSegs; ti++) {
      const a = ri * stride + ti;
      const b = (ri + 1) * stride + ti;
      const c = (ri + 1) * stride + (ti + 1);
      const d = ri * stride + (ti + 1);
      if (flipWinding) {
        indices.push(a, c, b, a, d, c);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function buildSectorElevationRoofGeometry(
  phiStart: number,
  phiSpanRad: number,
  thetaStart: number,
  flattenY: number,
  radialSegs: number,
  phiSegs: number
): THREE.BufferGeometry {
  const sinT = Math.sin(thetaStart);
  const cosT = Math.cos(thetaStart) * flattenY;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri <= radialSegs; ri++) {
    const r = ri / radialSegs;
    for (let pi = 0; pi <= phiSegs; pi++) {
      const phi = phiStart + (pi / phiSegs) * phiSpanRad;
      positions.push(-r * Math.cos(phi) * sinT, r * cosT, r * Math.sin(phi) * sinT);
    }
  }

  const stride = phiSegs + 1;
  for (let ri = 0; ri < radialSegs; ri++) {
    for (let pi = 0; pi < phiSegs; pi++) {
      const a = ri * stride + pi;
      const b = (ri + 1) * stride + pi;
      const c = (ri + 1) * stride + (pi + 1);
      const d = ri * stride + (pi + 1);
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function buildSectorBaseFloorGeometry(
  phiStart: number,
  phiSpanRad: number,
  radialSegs: number,
  phiSegs: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri <= radialSegs; ri++) {
    const r = ri / radialSegs;
    for (let pi = 0; pi <= phiSegs; pi++) {
      const phi = phiStart + (pi / phiSegs) * phiSpanRad;
      positions.push(-r * Math.cos(phi), 0, r * Math.sin(phi));
    }
  }

  const stride = phiSegs + 1;
  for (let ri = 0; ri < radialSegs; ri++) {
    for (let pi = 0; pi < phiSegs; pi++) {
      const a = ri * stride + pi;
      const b = (ri + 1) * stride + pi;
      const c = (ri + 1) * stride + (pi + 1);
      const d = ri * stride + (pi + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Creates a smooth, completely enclosed hemisphere or volumetric sector radiation lobe
 * with meshed radial side walls, upper elevation conical roof (when cutZenithCone=true),
 * and base floor when azimuthSpanDeg < 360°.
 * Unit radius = 1.0 so GSAP can smoothly animate scale.x / scale.y / scale.z.
 */
export function createCoverageDomeGeometry(
  coneHalfAngleDeg: number,
  azimuthSpanDeg: number,
  verticalFlattenRatio: number,
  cutZenithCone = false
): THREE.BufferGeometry {
  const isFull360 = azimuthSpanDeg >= 359;
  const phiSpanRad = THREE.MathUtils.degToRad(Math.max(15, Math.min(360, azimuthSpanDeg)));
  // Center sector along -Z (North = 0° azimuth in Three.js)
  // In SphereGeometry: x = -R*cos(phi)*sin(theta), z = R*sin(phi)*sin(theta)
  // For -Z direction: sin(phi) = -1, cos(phi) = 0 => phi = 1.5 * PI
  const phiStart = isFull360 ? 0 : Math.PI * 1.5 - phiSpanRad / 2;
  const thetaStart = cutZenithCone
    ? THREE.MathUtils.degToRad(Math.max(4, Math.min(78, coneHalfAngleDeg)))
    : 0;
  const thetaLength = Math.max(0.08, Math.PI / 2 - thetaStart);
  const flattenY = Math.max(0.28, Math.min(1.0, verticalFlattenRatio));

  const widthSegs = isFull360 ? 56 : Math.max(14, Math.round((azimuthSpanDeg / 120) * 28));
  const heightSegs = cutZenithCone ? 18 : 24;

  const shellGeo = new THREE.SphereGeometry(
    1,
    widthSegs,
    heightSegs,
    phiStart,
    phiSpanRad,
    thetaStart,
    thetaLength
  );

  // Flatten vertical profile slightly when antenna gain compresses elevation lobe
  if (flattenY !== 1) {
    shellGeo.scale(1, flattenY, 1);
  }

  const radialSegs = 12;

  if (isFull360) {
    if (cutZenithCone && thetaStart > 0.01) {
      const coneRoof = buildSectorElevationRoofGeometry(
        0,
        Math.PI * 2,
        thetaStart,
        flattenY,
        radialSegs,
        widthSegs
      );
      return mergePositionGeometries([shellGeo, coneRoof]);
    }
    shellGeo.computeVertexNormals();
    return shellGeo;
  }

  // Enclose both radial side walls, upper elevation conical roof, and base floor
  const wallLeft = buildSectorRadialWallGeometry(
    phiStart,
    flattenY,
    radialSegs,
    14,
    false,
    thetaStart
  );
  const wallRight = buildSectorRadialWallGeometry(
    phiStart + phiSpanRad,
    flattenY,
    radialSegs,
    14,
    true,
    thetaStart
  );
  const baseFloor = buildSectorBaseFloorGeometry(phiStart, phiSpanRad, radialSegs, widthSegs);
  const parts: THREE.BufferGeometry[] = [shellGeo, wallLeft, wallRight, baseFloor];
  if (cutZenithCone && thetaStart > 0.01) {
    parts.push(
      buildSectorElevationRoofGeometry(
        phiStart,
        phiSpanRad,
        thetaStart,
        flattenY,
        radialSegs,
        widthSegs
      )
    );
  }

  return mergePositionGeometries(parts);
}

/**
 * Creates a visual boundary rim around the zenith Cone of Silence (360°)
 * or the upper elevation wedge contour (sector < 360°) so operators clearly
 * see both azimuth opening angle and maximum elevation angle in 3D.
 */
export function createConeOfSilenceRimGeometry(
  coneHalfAngleDeg: number,
  verticalFlattenRatio: number,
  azimuthSpanDeg = 360
): THREE.BufferGeometry {
  const coneRad = THREE.MathUtils.degToRad(Math.max(4, Math.min(78, coneHalfAngleDeg)));
  const r = Math.sin(coneRad);
  const y = Math.cos(coneRad) * Math.max(0.28, Math.min(1.0, verticalFlattenRatio));
  const points: THREE.Vector3[] = [];

  if (azimuthSpanDeg >= 359) {
    const segs = 48;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      points.push(new THREE.Vector3(-Math.cos(a) * r, y, Math.sin(a) * r));
    }
  } else {
    const phiSpanRad = THREE.MathUtils.degToRad(Math.max(15, Math.min(360, azimuthSpanDeg)));
    const phiStart = Math.PI * 1.5 - phiSpanRad / 2;
    const segs = 32;
    points.push(new THREE.Vector3(0, 0, 0));
    for (let i = 0; i <= segs; i++) {
      const phi = phiStart + (i / segs) * phiSpanRad;
      points.push(new THREE.Vector3(-Math.cos(phi) * r, y, Math.sin(phi) * r));
    }
    points.push(new THREE.Vector3(0, 0, 0));
  }

  return new THREE.BufferGeometry().setFromPoints(points);
}

/* ============================================================================
 * COMPOSITE MULTI-PART 3D EQUIPMENT MODELS (GROUNDED AT Y = 0)
 * ============================================================================ */

export interface RFSensorModelRig {
  group: THREE.Group;
  sectorPanelPivot: THREE.Group;
  omniArrayGroup: THREE.Group;
}

export function buildRFSensorModel(): RFSensorModelRig {
  const group = new THREE.Group();

  const matConcrete = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.1,
  });
  const matDarkArmor = new THREE.MeshStandardMaterial({
    color: 0x263448,
    roughness: 0.55,
    metalness: 0.45,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.85,
  });
  const matRadome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.15,
  });
  const matAccent = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.2,
  });

  // 1. Octagonal tactical concrete base pad
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 0.35, 8), matConcrete);
  pad.position.y = 0.175;
  pad.receiveShadow = true;
  group.add(pad);

  // 2. Ruggedized RF Receiver Shelter Cabinet
  const shelter = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.3), matDarkArmor);
  shelter.position.set(0.75, 0.9, 0.45);
  shelter.castShadow = true;
  group.add(shelter);

  // Cooling louver trim on cabinet
  const louver = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 1.36), matSteel);
  louver.position.set(0.75, 0.92, 0.45);
  group.add(louver);

  // 3. Telescoping antenna mast with reinforcement collars
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.2, 12), matDarkArmor);
  mastBase.position.y = 0.95;
  mastBase.castShadow = true;
  group.add(mastBase);

  const mastUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.6, 12), matSteel);
  mastUpper.position.y = 3.1;
  mastUpper.castShadow = true;
  group.add(mastUpper);

  // Mast collar rings
  for (const h of [1.6, 2.8, 4.1]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12), matDarkArmor);
    collar.position.y = h;
    group.add(collar);
  }

  // 4. Circular 8-Element Direction Finding (DF) Antenna Array
  const omniArrayGroup = new THREE.Group();
  omniArrayGroup.position.y = 4.65;

  const dfRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 10, 32), matSteel);
  dfRing.rotation.x = Math.PI / 2;
  omniArrayGroup.add(dfRing);

  const centralHub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.55, 16), matRadome);
  omniArrayGroup.add(centralHub);

  const accentBand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 16), matAccent);
  accentBand.position.y = 0.14;
  omniArrayGroup.add(accentBand);

  // 8 vertical dipole DF elements + radial spokes
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 0.95;
    const z = Math.sin(angle) * 0.95;

    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6), matSteel);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = -angle;
    spoke.position.set(x * 0.5, 0, z * 0.5);
    omniArrayGroup.add(spoke);

    const dipole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), matRadome);
    dipole.position.set(x, 0.15, z);
    omniArrayGroup.add(dipole);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), matAccent);
    tip.position.set(x, 0.74, z);
    omniArrayGroup.add(tip);
  }
  group.add(omniArrayGroup);

  // 5. Directional Sector Panel Antenna Mount (rotates to sectorAzimuth)
  const sectorPanelPivot = new THREE.Group();
  sectorPanelPivot.position.y = 4.65;

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.65), matDarkArmor);
  bracket.position.set(0, 0, -0.35);
  sectorPanelPivot.add(bracket);

  const panelBody = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.45, 0.24), matRadome);
  panelBody.position.set(0, 0.1, -0.75);
  panelBody.castShadow = true;
  sectorPanelPivot.add(panelBody);

  const panelFace = new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.28, 0.05), matAccent);
  panelFace.position.set(0, 0.1, -0.88);
  sectorPanelPivot.add(panelFace);

  sectorPanelPivot.visible = false;
  group.add(sectorPanelPivot);

  return { group, sectorPanelPivot, omniArrayGroup };
}

export interface AESARadarModelRig {
  group: THREE.Group;
  singleFaceGroup: THREE.Group;
  singleFaceTiltGroup: THREE.Group;
  triFaceGroup: THREE.Group;
  quadFaceGroup: THREE.Group;
}

export function buildAESARadarModel(aesaPanelTex: THREE.CanvasTexture): AESARadarModelRig {
  const group = new THREE.Group();

  const matBase = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.82,
    metalness: 0.18,
  });
  const matHull = new THREE.MeshStandardMaterial({
    color: 0x2c3a4f,
    roughness: 0.48,
    metalness: 0.55,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.88,
  });
  const matPanelFace = new THREE.MeshStandardMaterial({
    map: aesaPanelTex,
    roughness: 0.32,
    metalness: 0.62,
  });

  // 1. Tactical concrete base + 4 hydraulic outriggers
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.65, 0.38, 8), matBase);
  pad.position.y = 0.19;
  pad.receiveShadow = true;
  group.add(pad);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 1.45), matHull);
    arm.position.set(Math.sin(a) * 1.85, 0.45, Math.cos(a) * 1.85);
    arm.rotation.y = a;
    group.add(arm);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.36, 8), matSteel);
    foot.position.set(Math.sin(a) * 2.45, 0.18, Math.cos(a) * 2.45);
    group.add(foot);
  }

  // 2. Pedestal & Radar Cooling/Power Chassis
  const chassis = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, 1.55, 8), matHull);
  chassis.position.y = 1.15;
  chassis.castShadow = true;
  group.add(chassis);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.9, 0.65, 12), matSteel);
  neck.position.y = 2.25;
  group.add(neck);

  // 3A. Single-Face Planar AESA Panel Assembly (used for static 1-face & rotating 360°)
  const singleFaceGroup = new THREE.Group();
  singleFaceGroup.position.y = 3.65;

  const singleFaceTiltGroup = new THREE.Group();
  singleFaceGroup.add(singleFaceTiltGroup);

  const backHousing = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.05, 0.62), matHull);
  backHousing.rotation.x = THREE.MathUtils.degToRad(16);
  backHousing.castShadow = true;
  singleFaceTiltGroup.add(backHousing);

  const arrayFace = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 1.82), matPanelFace);
  arrayFace.position.set(0, 0.09, -0.32);
  arrayFace.rotation.y = Math.PI;
  arrayFace.rotation.x = THREE.MathUtils.degToRad(-16);
  singleFaceTiltGroup.add(arrayFace);

  // Cooling fins behind panel
  for (let k = -3; k <= 3; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 0.3), matSteel);
    fin.position.set(k * 0.32, -0.05, 0.36);
    fin.rotation.x = THREE.MathUtils.degToRad(16);
    singleFaceTiltGroup.add(fin);
  }
  group.add(singleFaceGroup);

  // 3B. Tri-Face 360° AESA Phased Array Turret (3 planar faces at 0°, 120°, 240°)
  const triFaceGroup = new THREE.Group();
  triFaceGroup.position.y = 3.55;

  const triCore = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.72, 1.95, 3), matHull);
  triCore.rotation.y = Math.PI;
  triCore.castShadow = true;
  triFaceGroup.add(triCore);

  const triCap = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.32, 0.42, 6), matSteel);
  triCap.position.y = 1.15;
  triFaceGroup.add(triCap);

  for (let i = 0; i < 3; i++) {
    const facePivot = new THREE.Group();
    facePivot.rotation.y = (i * Math.PI * 2) / 3;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.72, 0.24), matHull);
    frame.position.set(0, 0, -1.06);
    frame.rotation.x = THREE.MathUtils.degToRad(15);
    facePivot.add(frame);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.54), matPanelFace);
    face.position.set(0, 0.03, -1.19);
    face.rotation.y = Math.PI;
    face.rotation.x = THREE.MathUtils.degToRad(-15);
    facePivot.add(face);

    triFaceGroup.add(facePivot);
  }
  triFaceGroup.visible = false;
  group.add(triFaceGroup);

  // 3C. Quad-Face 360° AESA Phased Array Turret (4 planar faces at 0°, 90°, 180°, 270°)
  const quadFaceGroup = new THREE.Group();
  quadFaceGroup.position.y = 3.55;

  const coreTurret = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.75, 1.95, 4), matHull);
  coreTurret.rotation.y = Math.PI / 4;
  coreTurret.castShadow = true;
  quadFaceGroup.add(coreTurret);

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.35, 0.45, 8), matSteel);
  topCap.position.y = 1.15;
  quadFaceGroup.add(topCap);

  // 4 distinct tilted AESA planar faces
  for (let i = 0; i < 4; i++) {
    const facePivot = new THREE.Group();
    facePivot.rotation.y = (i * Math.PI) / 2;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.65, 0.24), matHull);
    frame.position.set(0, 0, -1.28);
    frame.rotation.x = THREE.MathUtils.degToRad(14);
    facePivot.add(frame);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.48), matPanelFace);
    face.position.set(0, 0.03, -1.41);
    face.rotation.y = Math.PI;
    face.rotation.x = THREE.MathUtils.degToRad(-14);
    facePivot.add(face);

    quadFaceGroup.add(facePivot);
  }
  quadFaceGroup.visible = false;
  group.add(quadFaceGroup);

  return { group, singleFaceGroup, singleFaceTiltGroup, triFaceGroup, quadFaceGroup };
}

export interface RFJammerModelRig {
  group: THREE.Group;
  panGroup: THREE.Group;
  tiltGroup: THREE.Group;
  directionalGunGroup: THREE.Group;
  omniCrownGroup: THREE.Group;
  emitterGlowMat: THREE.MeshStandardMaterial;
}

export function buildRFJammerModel(): RFJammerModelRig {
  const group = new THREE.Group();

  const matPad = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.15,
  });
  const matArmor = new THREE.MeshStandardMaterial({
    color: 0x293548,
    roughness: 0.5,
    metalness: 0.55,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.22,
    metalness: 0.88,
  });
  const emitterGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.2,
    roughness: 0.25,
    metalness: 0.35,
  });

  // 1. Tactical pedestal base + RF Power Amplifier cabinet
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 0.36, 8), matPad);
  pad.position.y = 0.18;
  pad.receiveShadow = true;
  group.add(pad);

  const ampCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.35, 1.55), matArmor);
  ampCabinet.position.y = 1.02;
  ampCabinet.castShadow = true;
  group.add(ampCabinet);

  // Heavy tripod/pedestal column
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.15, 12), matSteel);
  column.position.y = 2.25;
  group.add(column);

  // 2. 2-Axis Pan-Tilt Gimbal Mount
  const panGroup = new THREE.Group();
  panGroup.position.y = 2.85;
  group.add(panGroup);

  // U-shaped gimbal yoke
  const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 0.65), matArmor);
  panGroup.add(yokeBase);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.15, 0.52), matArmor);
  leftArm.position.set(-0.65, 0.62, 0);
  panGroup.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.15, 0.52), matArmor);
  rightArm.position.set(0.65, 0.62, 0);
  panGroup.add(rightArm);

  const tiltGroup = new THREE.Group();
  tiltGroup.position.y = 0.98;
  panGroup.add(tiltGroup);

  // 3A. Directional Multi-Band RF Jammer Gun / Panel Array (points toward -Z)
  const directionalGunGroup = new THREE.Group();

  const gunChassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 1.85), matArmor);
  gunChassis.castShadow = true;
  directionalGunGroup.add(gunChassis);

  // Dual high-gain directional waveguide barrels
  const barrelLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 1.45, 12), matSteel);
  barrelLeft.rotation.x = Math.PI / 2;
  barrelLeft.position.set(-0.28, 0.08, -1.45);
  directionalGunGroup.add(barrelLeft);

  const barrelRight = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 1.45, 12), matSteel);
  barrelRight.rotation.x = Math.PI / 2;
  barrelRight.position.set(0.28, 0.08, -1.45);
  directionalGunGroup.add(barrelRight);

  // Front phased directional emitter grille
  const emitterFace = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.14), emitterGlowMat);
  emitterFace.position.set(0, 0.04, -0.96);
  directionalGunGroup.add(emitterFace);

  // Top electro-optical tracking scope
  const optic = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.72, 12), matSteel);
  optic.rotation.x = Math.PI / 2;
  optic.position.set(0, 0.52, -0.35);
  directionalGunGroup.add(optic);

  tiltGroup.add(directionalGunGroup);

  // 3B. Omni-Directional 360° High-Power Jammer Crown (mounted atop panGroup)
  const omniCrownGroup = new THREE.Group();
  omniCrownGroup.position.y = 0.95;

  const crownHub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.55, 12), matArmor);
  omniCrownGroup.add(crownHub);

  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 24), emitterGlowMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.25;
  omniCrownGroup.add(glowRing);

  // 4 vertical multi-band fiberglass collinear omni whips
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 8), matSteel);
    rod.position.set(Math.cos(a) * 0.55, 1.15, Math.sin(a) * 0.55);
    omniCrownGroup.add(rod);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), emitterGlowMat);
    cap.position.set(Math.cos(a) * 0.55, 2.22, Math.sin(a) * 0.55);
    omniCrownGroup.add(cap);
  }

  omniCrownGroup.visible = false;
  panGroup.add(omniCrownGroup);

  return {
    group,
    panGroup,
    tiltGroup,
    directionalGunGroup,
    omniCrownGroup,
    emitterGlowMat,
  };
}

export function buildPilotStationModel(): THREE.Group {
  const group = new THREE.Group();

  const matCase = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.35,
  });
  const matTrim = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.2,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.3,
    metalness: 0.8,
  });

  // Ground control pad
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.25, 8), matCase);
  pad.position.y = 0.125;
  group.add(pad);

  // Operator shelter / tactical case
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.1), matCase);
  body.position.y = 0.72;
  body.castShadow = true;
  group.add(body);

  // Status beacon strip
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.16), matTrim);
  strip.position.y = 1.08;
  group.add(strip);

  // RC Control Link Mast + Patch Antenna
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.4, 8), matSteel);
  mast.position.set(0, 2.1, 0);
  group.add(mast);

  const dish = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.14), matTrim);
  dish.position.set(0, 3.25, 0);
  group.add(dish);

  return group;
}

export interface UAVModelRig {
  group: THREE.Group;
  variants: Record<UAVTargetType, THREE.Group>;
  rotors: THREE.Mesh[];
  pusherProps: THREE.Mesh[];
  beaconMat: THREE.MeshStandardMaterial;
}

export function buildUAVModel(): UAVModelRig {
  const group = new THREE.Group();

  const matCarbon = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.75,
  });
  const matDarkMatte = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.52,
    metalness: 0.45,
  });
  const matShell = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.3,
    metalness: 0.25,
  });
  const matMiniGray = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.38,
    metalness: 0.18,
  });
  const matAccentRed = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.3,
  });
  const matFixedWing = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.36,
    metalness: 0.35,
  });
  const matRotor = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.2,
    metalness: 0.6,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const rotors: THREE.Mesh[] = [];
  const pusherProps: THREE.Mesh[] = [];

  const addRotorAssembly = (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    bladeLen: number,
    ringInner: number,
    ringOuter: number
  ) => {
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(bladeLen * 0.12, bladeLen * 0.14, 0.2, 10),
      matCarbon
    );
    motor.position.set(x, y, z);
    parent.add(motor);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(bladeLen, 0.025, bladeLen * 0.1), matRotor);
    blade.position.set(x, y + 0.13, z);
    parent.add(blade);
    rotors.push(blade);

    const rotorRing = new THREE.Mesh(new THREE.RingGeometry(ringInner, ringOuter, 20), matRotor);
    rotorRing.rotation.x = -Math.PI / 2;
    rotorRing.position.set(x, y + 0.13, z);
    parent.add(rotorRing);
  };

  /* ----- Variant 1: Tactical Quadcopter FPV ----- */
  const quadGroup = new THREE.Group();
  const qBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 1.15), matShell);
  quadGroup.add(qBody);
  const qGimbal = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), matCarbon);
  qGimbal.position.set(0, -0.24, -0.25);
  quadGroup.add(qGimbal);
  const qBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), beaconMat);
  qBeacon.position.set(0, 0.24, 0);
  quadGroup.add(qBeacon);

  const armAngles4 = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  for (const angle of armAngles4) {
    const dx = Math.cos(angle) * 1.15;
    const dz = Math.sin(angle) * 1.15;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.14), matCarbon);
    arm.position.set(dx * 0.5, 0.02, dz * 0.5);
    arm.rotation.y = -angle;
    quadGroup.add(arm);
    addRotorAssembly(quadGroup, dx, 0.08, dz, 1.05, 0.46, 0.54);
  }
  group.add(quadGroup);

  /* ----- Variant 2: DJI Mini Series (Ultra-Compact Micro Folding Quad) ----- */
  const miniGroup = new THREE.Group();
  const miniBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.88), matMiniGray);
  miniGroup.add(miniBody);
  const miniNoseCam = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), matDarkMatte);
  miniNoseCam.position.set(0, -0.02, -0.46);
  miniGroup.add(miniNoseCam);
  const miniBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), beaconMat);
  miniBeacon.position.set(0, 0.16, 0.05);
  miniGroup.add(miniBeacon);
  for (const angle of armAngles4) {
    const dx = Math.cos(angle) * 0.78;
    const dz = Math.sin(angle) * 0.78;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.08), matMiniGray);
    arm.position.set(dx * 0.52, 0.0, dz * 0.52);
    arm.rotation.y = -angle;
    miniGroup.add(arm);
    addRotorAssembly(miniGroup, dx, 0.04, dz, 0.68, 0.28, 0.34);
  }
  miniGroup.visible = false;
  group.add(miniGroup);

  /* ----- Variant 3: DJI Matrice RTK (Industrial Enterprise Quad + Landing Skids) ----- */
  const matriceGroup = new THREE.Group();
  const mCore = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.44, 1.38), matDarkMatte);
  matriceGroup.add(mCore);
  const mBattLeft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.65), matCarbon);
  mBattLeft.position.set(-0.34, 0.08, 0.62);
  matriceGroup.add(mBattLeft);
  const mBattRight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.65), matCarbon);
  mBattRight.position.set(0.34, 0.08, 0.62);
  matriceGroup.add(mBattRight);
  // Dual RTK GPS Mushroom Antennas on top
  for (const sx of [-0.42, 0.42]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 8), matCarbon);
    stalk.position.set(sx, 0.38, -0.15);
    matriceGroup.add(stalk);
    const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), matShell);
    puck.position.set(sx, 0.58, -0.15);
    matriceGroup.add(puck);
  }
  // Underbelly Zenmuse H20T EO/IR Payload Pod
  const mPod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.46), matCarbon);
  mPod.position.set(0, -0.46, -0.25);
  matriceGroup.add(mPod);
  // Enterprise Carbon Landing Skids
  for (const sx of [-0.68, 0.68]) {
    const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8), matCarbon);
    leg1.position.set(sx, -0.52, -0.3);
    leg1.rotation.z = sx > 0 ? -0.18 : 0.18;
    matriceGroup.add(leg1);
    const leg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8), matCarbon);
    leg2.position.set(sx, -0.52, 0.32);
    leg2.rotation.z = sx > 0 ? -0.18 : 0.18;
    matriceGroup.add(leg2);
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.55, 8), matCarbon);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx * 1.12, -0.96, 0);
    matriceGroup.add(skid);
  }
  const mBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), beaconMat);
  mBeacon.position.set(0, 0.32, 0.25);
  matriceGroup.add(mBeacon);
  for (const angle of armAngles4) {
    const dx = Math.cos(angle) * 1.65;
    const dz = Math.sin(angle) * 1.65;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.05, 8), matCarbon);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -angle;
    arm.position.set(dx * 0.5, 0.08, dz * 0.5);
    matriceGroup.add(arm);
    // Red enterprise accent ring on front arms
    if (dz < 0) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 8), matAccentRed);
      collar.rotation.z = Math.PI / 2;
      collar.rotation.y = -angle;
      collar.position.set(dx * 0.82, 0.08, dz * 0.82);
      matriceGroup.add(collar);
    }
    addRotorAssembly(matriceGroup, dx, 0.14, dz, 1.45, 0.64, 0.74);
  }
  matriceGroup.visible = false;
  group.add(matriceGroup);

  /* ----- Variant 4: Fixed-Wing Reconnaissance / Loitering UAV ----- */
  const fixedGroup = new THREE.Group();
  // Aerodynamic fuselage aligned along -Z (nose at -Z, pusher prop at +Z)
  const fBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.45, 12), matFixedWing);
  fBody.rotation.x = Math.PI / 2;
  fixedGroup.add(fBody);
  const fNose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 12), matCarbon);
  fNose.rotation.x = -Math.PI / 2;
  fNose.position.set(0, 0, -1.55);
  fixedGroup.add(fNose);
  // Swept Main Wings
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.07, 0.58), matShell);
  leftWing.position.set(-1.02, 0.04, -0.05);
  leftWing.rotation.y = -0.18;
  fixedGroup.add(leftWing);
  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.07, 0.58), matShell);
  rightWing.position.set(1.02, 0.04, -0.05);
  rightWing.rotation.y = 0.18;
  fixedGroup.add(rightWing);
  // Wingtip winglets
  for (const sx of [-2.02, 2.02]) {
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.44), matAccentRed);
    winglet.position.set(sx, 0.18, 0.14);
    fixedGroup.add(winglet);
  }
  // V-Tail stabilizers at rear (+Z)
  const vTailL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.34), matFixedWing);
  vTailL.position.set(-0.32, 0.24, 1.05);
  vTailL.rotation.z = -0.58;
  fixedGroup.add(vTailL);
  const vTailR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.34), matFixedWing);
  vTailR.position.set(0.32, 0.24, 1.05);
  vTailR.rotation.z = 0.58;
  fixedGroup.add(vTailR);
  // Underbelly EO turret
  const fTurret = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), matDarkMatte);
  fTurret.position.set(0, -0.22, -0.75);
  fixedGroup.add(fTurret);
  const fBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), beaconMat);
  fBeacon.position.set(0, 0.24, -0.35);
  fixedGroup.add(fBeacon);
  // Rear Pusher Propeller (spins around Z)
  const pusherProp = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.03), matRotor);
  pusherProp.position.set(0, 0, 1.32);
  fixedGroup.add(pusherProp);
  pusherProps.push(pusherProp);
  fixedGroup.visible = false;
  group.add(fixedGroup);

  /* ----- Variant 5: Heavy-Lift 6-Rotor Hexacopter ----- */
  const hexaGroup = new THREE.Group();
  const hDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.88, 0.26, 6), matCarbon);
  hexaGroup.add(hDeck);
  const hCanopy = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.28, 6), matShell);
  hCanopy.position.y = 0.22;
  hexaGroup.add(hCanopy);
  const hPayload = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.52, 12), matDarkMatte);
  hPayload.position.y = -0.4;
  hexaGroup.add(hPayload);
  const hBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), beaconMat);
  hBeacon.position.y = 0.44;
  hexaGroup.add(hBeacon);
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const dx = Math.cos(angle) * 1.62;
    const dz = Math.sin(angle) * 1.62;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.75, 8), matCarbon);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -angle;
    arm.position.set(dx * 0.52, 0.02, dz * 0.52);
    hexaGroup.add(arm);
    addRotorAssembly(hexaGroup, dx, 0.08, dz, 1.18, 0.52, 0.6);
  }
  hexaGroup.visible = false;
  group.add(hexaGroup);

  return {
    group,
    variants: {
      quadcopter: quadGroup,
      dji_mini: miniGroup,
      dji_matrice: matriceGroup,
      fixed_wing: fixedGroup,
      hexacopter: hexaGroup,
    },
    rotors,
    pusherProps,
    beaconMat,
  };
}

export interface SwarmFollowerUAVRig {
  group: THREE.Group;
  rotors: THREE.Mesh[];
  beaconMat: THREE.MeshStandardMaterial;
}

export function buildSwarmFollowerUAVModel(): SwarmFollowerUAVRig {
  const group = new THREE.Group();

  const matCarbon = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.38,
    metalness: 0.72,
  });
  const matShell = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.32,
    metalness: 0.25,
  });
  const matRotor = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.22,
    metalness: 0.6,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.3, 1.04), matShell);
  group.add(body);

  const noseVisor = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), matCarbon);
  noseVisor.position.set(0, -0.18, -0.25);
  group.add(noseVisor);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), beaconMat);
  beacon.position.set(0, 0.24, 0);
  group.add(beacon);

  const rotors: THREE.Mesh[] = [];
  const armGeo = new THREE.BoxGeometry(1.36, 0.08, 0.12);
  const motorGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.18, 8);
  const bladeGeo = new THREE.BoxGeometry(0.92, 0.024, 0.09);
  const ringGeo = new THREE.RingGeometry(0.4, 0.47, 16);

  const armAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  for (const angle of armAngles) {
    const dx = Math.cos(angle) * 1.02;
    const dz = Math.sin(angle) * 1.02;

    const arm = new THREE.Mesh(armGeo, matCarbon);
    arm.position.set(dx * 0.5, 0.02, dz * 0.5);
    arm.rotation.y = -angle;
    group.add(arm);

    const motor = new THREE.Mesh(motorGeo, matCarbon);
    motor.position.set(dx, 0.08, dz);
    group.add(motor);

    const blade = new THREE.Mesh(bladeGeo, matRotor);
    blade.position.set(dx, 0.2, dz);
    group.add(blade);
    rotors.push(blade);

    const ring = new THREE.Mesh(ringGeo, matRotor);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(dx, 0.2, dz);
    group.add(ring);
  }

  return { group, rotors, beaconMat };
}

export interface BirdModelRig {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
}

export function buildBirdModel(): BirdModelRig {
  const group = new THREE.Group();
  const matFeather = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xb45309,
    emissiveIntensity: 0.45,
    roughness: 0.6,
    metalness: 0.1,
  });

  const torso = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), matFeather);
  torso.rotation.x = Math.PI / 2;
  group.add(torso);

  const leftWing = new THREE.Group();
  const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.34), matFeather);
  lMesh.position.set(-0.42, 0, 0);
  leftWing.add(lMesh);
  group.add(leftWing);

  const rightWing = new THREE.Group();
  const rMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.34), matFeather);
  rMesh.position.set(0.42, 0, 0);
  rightWing.add(rMesh);
  group.add(rightWing);

  return { group, leftWing, rightWing };
}

/* ============================================================================
 * COMPOSITE 3D EO/IR GIMBAL TURRET & OPTICAL FOV FRUSTUM
 * ============================================================================ */

export interface EOIRCameraModelRig {
  group: THREE.Group;
  panGroup: THREE.Group;
  tiltGroup: THREE.Group;
  eoLensMat: THREE.MeshPhysicalMaterial;
  irLensMat: THREE.MeshStandardMaterial;
}

export function buildEOIRCameraModel(): EOIRCameraModelRig {
  const group = new THREE.Group();

  const matBase = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.15,
  });
  const matArmor = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.55,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.22,
    metalness: 0.88,
  });
  const matTurretWhite = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.34,
    metalness: 0.28,
  });
  const eoLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.65,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
  });
  const irLensMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.5,
    roughness: 0.18,
    metalness: 0.85,
  });

  // 1. Reinforced octagonal pad + vibration-isolated mast column
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.25, 0.35, 8), matBase);
  pad.position.y = 0.175;
  pad.receiveShadow = true;
  group.add(pad);

  const controlBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.05, 1.2), matArmor);
  controlBox.position.set(0, 0.88, 0);
  controlBox.castShadow = true;
  group.add(controlBox);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.25, 12), matSteel);
  mast.position.y = 2.48;
  mast.castShadow = true;
  group.add(mast);

  // 2. Stabilized 2-Axis Pan-Tilt EO/IR Gimbal Turret
  const panGroup = new THREE.Group();
  panGroup.position.y = 3.65;
  group.add(panGroup);

  const yokeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.28, 16), matArmor);
  panGroup.add(yokeBase);

  const leftYoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.56), matTurretWhite);
  leftYoke.position.set(-0.76, 0.62, 0);
  panGroup.add(leftYoke);

  const rightYoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.56), matTurretWhite);
  rightYoke.position.set(0.76, 0.62, 0);
  panGroup.add(rightYoke);

  const tiltGroup = new THREE.Group();
  tiltGroup.position.y = 0.85;
  panGroup.add(tiltGroup);

  // Armored spherical multi-sensor payload head
  const ballHead = new THREE.Mesh(new THREE.SphereGeometry(0.66, 20, 16), matTurretWhite);
  ballHead.castShadow = true;
  tiltGroup.add(ballHead);

  // Front sensor bezel face (pointing toward -Z)
  const sensorFace = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.76, 0.36), matArmor);
  sensorFace.position.set(0, 0, -0.52);
  tiltGroup.add(sensorFace);

  // Left: Large Telephoto EO Daylight Optical Lens
  const eoBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 16), matSteel);
  eoBarrel.rotation.x = Math.PI / 2;
  eoBarrel.position.set(-0.24, 0.04, -0.74);
  tiltGroup.add(eoBarrel);

  const eoGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16), eoLensMat);
  eoGlass.rotation.x = Math.PI / 2;
  eoGlass.position.set(-0.24, 0.04, -0.9);
  tiltGroup.add(eoGlass);

  // Right: Germanium LWIR Thermal Infrared Lens
  const irBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.28, 16), matSteel);
  irBarrel.rotation.x = Math.PI / 2;
  irBarrel.position.set(0.24, 0.04, -0.72);
  tiltGroup.add(irBarrel);

  const irGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), irLensMat);
  irGlass.rotation.x = Math.PI / 2;
  irGlass.position.set(0.24, 0.04, -0.86);
  tiltGroup.add(irGlass);

  // Top center: Laser Rangefinder (LRF) emitter aperture
  const lrfHood = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.22, 10), matArmor);
  lrfHood.rotation.x = Math.PI / 2;
  lrfHood.position.set(0, 0.28, -0.7);
  tiltGroup.add(lrfHood);

  return { group, panGroup, tiltGroup, eoLensMat, irLensMat };
}

/**
 * Unit-length rectangular optical FOV pyramid extending from apex (0,0,0) along -Z to z = -1.
 * Scale X/Y by tan(halfFov) * range and Z by range via GSAP for silky optical zoom morphing!
 */
export function createOpticalFrustumGeometry(): {
  fillGeo: THREE.BufferGeometry;
  edgesGeo: THREE.BufferGeometry;
} {
  // Vertices: apex (0,0,0) and 4 far-plane corners at z = -1, x = ±1, y = ±1
  const v = [
    0, 0, 0, // 0: apex
    -1, 1, -1, // 1: top-left
    1, 1, -1, // 2: top-right
    1, -1, -1, // 3: bottom-right
    -1, -1, -1, // 4: bottom-left
  ];
  const indices = [
    0, 1, 2, // top face
    0, 2, 3, // right face
    0, 3, 4, // bottom face
    0, 4, 1, // left face
  ];
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  fillGeo.setIndex(indices);
  fillGeo.computeVertexNormals();

  // Crisp pyramid wireframe edges
  const edgePts = [
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, 1, -1),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, -1),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, -1, -1),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(-1, 1, -1), new THREE.Vector3(1, 1, -1),
    new THREE.Vector3(1, 1, -1), new THREE.Vector3(1, -1, -1),
    new THREE.Vector3(1, -1, -1), new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(-1, -1, -1), new THREE.Vector3(-1, 1, -1),
  ];
  const edgesGeo = new THREE.BufferGeometry().setFromPoints(edgePts);

  return { fillGeo, edgesGeo };
}

/* ============================================================================
 * SAFE RECOVERY LANDING ZONE PAD (FOR GNSS SPOOFING & PROTOCOL TAKEOVER)
 * ============================================================================ */

export function buildSafeZonePadModel(maxAnisotropy: number): THREE.Group {
  const group = new THREE.Group();

  // Procedural CanvasTexture for Safe Recovery Pad ("SAFE / H")
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#10b981';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  ctx.strokeStyle = '#34d399';
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp "H" recovery zone stencil
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 92px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H', size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(3.8, 36),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.1;
  group.add(disc);

  // 4 Low tactical perimeter recovery beacons
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.4,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.85, 8), postMat);
    post.position.set(Math.cos(a) * 3.85, 0.425, Math.sin(a) * 3.85);
    group.add(post);
  }

  return group;
}
