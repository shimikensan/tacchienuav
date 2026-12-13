export type SubsystemId = 'rf-sensor' | 'aesa-radar' | 'eo-ir' | 'rf-jammer' | 'sensor-fusion';

export type MapLayerType = 'dark' | 'satellite' | 'street';
export type MapPlacementTarget = 'station' | 'uav' | 'pilot';

export interface StationCoords {
  lat: number;
  lng: number;
}

/* ---------- Swarm Attack Scenario (Multi-Target AESA & Jammer Allocation) ---------- */
export type SwarmFormation = 'converging_wave' | 'pincer_flank' | 'saturated_corridor';
export type SwarmJammerPolicy = 'priority_threat' | 'time_share_slew';

export interface SwarmConfig {
  enabled: boolean;
  count: number; // 4 - 12 simultaneous UAVs
  formation: SwarmFormation;
  radarMaxChannels: number; // 2 - 12 simultaneous AESA tracking beams
  jammerSwarmPolicy: SwarmJammerPolicy;
}

export interface SwarmTargetTelemetry {
  id: string; // SWM-01 .. SWM-12
  relMeters: { x: number; y: number; z: number };
  distanceM: number;
  azimuthDeg: number;
  elevationDeg: number;
  snrDb: number;
  isNLOS: boolean;
  radarStatus: RadarTrackStatus;
  radarChannelSlot: number | null;
  radarChannelState: 'LOCKED' | 'SATURATED_QUEUE' | 'UNDETECTED';
  rfStatus: RFDetectionStatus;
  rfRxPowerDbm: number;
  rfSnrMarginDb: number;
  remoteIdStatus: RemoteIdStatus;
  remoteIdUasId: string;
  remoteIdUavLat: number;
  remoteIdUavLng: number;
  remoteIdPilotRelMeters: { x: number; z: number };
  remoteIdPilotLat: number;
  remoteIdPilotLng: number;
  remoteIdPilotDistanceM: number;
  remoteIdPilotAzimuthDeg: number;
  remoteIdCrcValidPct: number;
  jammerEffective: boolean;
  failSafeState: UAVFailSafeState;
  threatScore: number;
}

export interface SwarmSummaryTelemetry {
  enabled: boolean;
  totalCount: number;
  detectedCount: number;
  lockedCount: number;
  queuedOverflowCount: number;
  radarMaxChannels: number;
  channelUtilizationPct: number;
  rfDetectedCount: number;
  remoteIdDecodedCount: number;
  suppressedCount: number;
  unsuppressedThreatCount: number;
  activeJamTargetId: string | null;
  targets: SwarmTargetTelemetry[];
}

/* ---------- Subsystem 1: RF Sensor (+ Remote ID Decoding) ---------- */
export type RFAntennaType = 'omni' | 'sector';
export type RFScanBand = '900' | '2400' | '5800';
export type RFEnvironment = 'open' | 'suburban' | 'urban';
export type UAVFlightMode = 'rc_active' | 'autonomous_silent';
export type RemoteIdProtocol = 'dji_droneid' | 'wifi_nan' | 'ble5_lr';
export type RemoteIdStatus =
  | 'DISABLED'
  | 'DECODED'
  | 'WEAK_SIGNAL'
  | 'BAND_MISMATCH'
  | 'NO_SIGNAL';

export interface RFSensorParams {
  uavFlightMode: UAVFlightMode;
  antennaType: RFAntennaType;
  sectorAzimuthDeg: number; // 0 - 360
  antennaGainDbi: number; // 0 - 18 dBi
  scanBandMHz: RFScanBand;
  sensitivityDbm: number; // -110 to -75 dBm
  environment: RFEnvironment;
  uavOrbitDistanceM: number; // 80 - 1600 m
  uavAltitudeM: number; // 20 - 1000 m
  // Remote ID Decoding parameters
  remoteIdEnabled: boolean;
  remoteIdProtocol: RemoteIdProtocol;
  pilotAzimuthDeg: number; // 0 - 360 deg (simulated Pilot position)
  pilotDistanceM: number; // 150 - 1200 m
}

export type RFDetectionStatus =
  | 'DETECTED'
  | 'RF_SILENT'
  | 'CONE_OF_SILENCE'
  | 'OUT_OF_RANGE'
  | 'OUT_OF_SECTOR'
  | 'NLOS_WEAK';

export interface RemoteIdTelemetry {
  enabled: boolean;
  protocol: RemoteIdProtocol;
  protocolLabel: string;
  channelLabel: string;
  status: RemoteIdStatus;
  uasId: string;
  uavModel: string;
  uavLat: number;
  uavLng: number;
  uavAltM: number;
  uavSpeedMs: number;
  uavHeadingDeg: number;
  pilotLat: number;
  pilotLng: number;
  pilotDistanceM: number;
  pilotAzimuthDeg: number;
  pilotRelMeters: { x: number; z: number };
  packetRateHz: number;
  crcValidPct: number;
  requiredSnrDb: number;
}

export interface RFSensorTelemetry {
  maxRangeM: number;
  verticalBeamwidthDeg: number;
  coneOfSilenceHalfAngleDeg: number;
  maxElevationDeg: number;
  pathLossExponent: number;
  uavDistanceM: number;
  uavAltitudeM: number;
  uavAzimuthDeg: number;
  uavElevationDeg: number;
  rxPowerDbm: number;
  snrMarginDb: number;
  isNLOS: boolean;
  autonomousSilent: boolean;
  status: RFDetectionStatus;
  remoteId: RemoteIdTelemetry;
}

/* ---------- Subsystem 2: AESA Radar ---------- */
export type AESAArrayConfig = 'single-120' | 'rotating-360' | 'tri-360' | 'quad-360';
export type AESABand = 'S' | 'X' | 'Ku';
export type WeatherCondition = 'clear' | 'moderate_rain' | 'storm';

export interface AESARadarParams {
  arrayConfig: AESAArrayConfig;
  arrayAzimuthDeg: number; // center azimuth when single-120
  sectorSpanDeg: number; // 30 - 150 deg azimuth opening angle when single-120
  rotationRpm: number; // 6 - 60 RPM when rotating-360
  band: AESABand;
  weather: WeatherCondition;
  txPowerW: number; // 50 - 1000 W
  antennaGainDb: number; // 20 - 38 dB
  maxElevationDeg: number; // 15 - 80 deg
  uavRcsM2: number; // 0.005 - 0.5 m²
  enableBirds: boolean;
  uavOrbitDistanceM: number;
  uavAltitudeM: number;
}

export type RadarTrackStatus =
  | 'TRACKING'
  | 'NLOS_BLOCKED'
  | 'CONE_OF_SILENCE'
  | 'OUT_OF_RANGE'
  | 'OUT_OF_SECTOR';

export interface BirdBlip {
  id: number;
  distanceM: number;
  azimuthDeg: number;
  altitudeM: number;
  rcsM2: number;
}

export interface AESARadarTelemetry {
  maxRangeM: number;
  coneOfSilenceHalfAngleDeg: number;
  weatherLossDb: number;
  wavelengthMm: number;
  uavDistanceM: number;
  uavAltitudeM: number;
  uavAzimuthDeg: number;
  uavElevationDeg: number;
  uavSpeedMs: number;
  snrDb: number;
  isNLOS: boolean;
  status: RadarTrackStatus;
  scanAzimuthDeg: number;
  birds: BirdBlip[];
}

/* ---------- Subsystem 3: EO/IR Optical & Thermal Camera (AI Classification) ---------- */
export type EOIRSensorMode = 'eo' | 'ir_white_hot' | 'ir_ironbow';
export type EOIRAtmosphere = 'clear' | 'fog' | 'night';
export type UAVTargetType =
  | 'dji_mini'
  | 'dji_matrice'
  | 'fixed_wing'
  | 'quadcopter'
  | 'hexacopter';

export interface UAVAICandidate {
  type: UAVTargetType;
  label: string;
  confidencePct: number;
}

export interface EOIRCameraParams {
  sensorMode: EOIRSensorMode;
  opticalZoom: number; // 1x - 40x
  atmosphere: EOIRAtmosphere;
  targetUavType: UAVTargetType;
  aiClassifierEnabled: boolean;
  autoTrack: boolean;
  manualAzimuthDeg: number;
  manualElevationDeg: number;
  lrfEnabled: boolean; // Laser Rangefinder
  uavOrbitDistanceM: number;
  uavAltitudeM: number;
}

export type EOIRTrackStatus =
  | 'IDENTIFIED'
  | 'RECOGNIZED'
  | 'DETECTED'
  | 'NLOS_BLOCKED'
  | 'OUT_OF_FOV'
  | 'POOR_VISIBILITY';

export interface EOIRCameraTelemetry {
  maxIdentificationRangeM: number;
  horizontalFovDeg: number;
  verticalFovDeg: number;
  pixelsOnTarget: number;
  contrastScore: number; // 0..100
  gimbalAzimuthDeg: number;
  gimbalElevationDeg: number;
  uavDistanceM: number;
  uavAltitudeM: number;
  uavAzimuthDeg: number;
  uavElevationDeg: number;
  uavOffsetFovX: number; // -1..+1 normalized within camera reticle
  uavOffsetFovY: number; // -1..+1 normalized within camera reticle
  isInFov: boolean;
  isNLOS: boolean;
  lrfMeasuredM: number | null;
  status: EOIRTrackStatus;
  // EO/IR AI UAV Recognition Readouts
  targetUavType: UAVTargetType;
  aiDetectedClass: string;
  aiCategory: string;
  aiConfidencePct: number;
  aiTopCandidates: UAVAICandidate[];
  estimatedWingspanM: number;
  thermalSignatureC: number;
}

/* ---------- Subsystem 4: Electronic Suppression (Jamming / GNSS Spoofing / Takeover) ---------- */
export type CountermeasureMode = 'jamming' | 'gnss_spoofing' | 'takeover';
export type JammerAntennaType = 'omni' | 'directional';
export type JammerWaveform = 'barrage' | 'sweeping' | 'smart_hopping';
export type SpoofingScenario = 'safe_zone' | 'geofence_push';
export type CardinalDirection = 'N' | 'E' | 'S' | 'W';
export type TakeoverCommand = 'hover' | 'escort_safe_zone' | 'manual_steer';
export type TakeoverPhase = 'IDLE' | 'SCANNING' | 'INJECTING' | 'HIJACKED' | 'BLOCKED';

export type UAVFailSafeState =
  | 'NORMAL'
  | 'RTH'
  | 'FORCED_LANDING'
  | 'ATTI'
  | 'SPOOFED_REDIRECT'
  | 'SPOOFED_PUSHBACK'
  | 'TAKEOVER_CONTROL';

export interface RFJammerParams {
  countermeasureMode: CountermeasureMode;
  txEnabled: boolean;
  antennaType: JammerAntennaType;
  autoTrack: boolean;
  manualAzimuthDeg: number;
  beamwidthDeg: number; // Directional cone full opening angle: 16 - 90 deg
  manualElevationDeg: number; // Directional gun manual elevation angle: -5 - 75 deg
  // RF Jamming parameters
  bandRC24: boolean;
  bandRC58: boolean;
  bandGNSS: boolean;
  waveform: JammerWaveform;
  txPowerW: number; // 10 - 500 W
  pilotAzimuthDeg: number; // 0 - 360 deg
  pilotDistanceM: number; // 150 - 2500 m
  // GNSS Spoofing parameters
  spoofScenario: SpoofingScenario;
  spoofPushDirection: CardinalDirection; // Earth cardinal direction: N (0°), E (90°), S (180°), W (270°)
  spoofPowerAdvantageDb: number; // +3 to +25 dB over true satellite signal
  safeZoneAzimuthDeg: number; // 0 - 360 deg
  safeZoneDistanceM: number; // 150 - 650 m
  // Protocol Takeover parameters
  takeoverCommand: TakeoverCommand;
  takeoverProtocol: 'ocusync' | 'mavlink' | 'wifi_rc';
  takeoverManualAzDeg: number;
  takeoverManualDistM: number;
  takeoverManualAltM: number;
}

export interface RFJammerTelemetry {
  countermeasureMode: CountermeasureMode;
  effectiveRangeM: number;
  jsRatioDb: number;
  gnssJsRatioDb: number;
  rcEffective: boolean;
  gnssEffective: boolean;
  jammerPowerAtUavDbm: number;
  pilotSignalAtUavDbm: number;
  jammerToUavDistanceM: number;
  pilotToUavDistanceM: number;
  uavAltitudeM: number;
  uavAzimuthDeg: number;
  aimAzimuthDeg: number;
  aimElevationDeg: number;
  isAimedAtUav: boolean;
  isNLOS: boolean;
  nlosPenaltyDb: number;
  isJammingEffective: boolean;
  failSafeState: UAVFailSafeState;
  sweepPhase: number; // 0..1 for HUD animation
  // GNSS Spoofing live readouts
  spoofMarginDb: number;
  spoofLocked: boolean;
  spoofCodeOffsetChips: number;
  safeZoneRelMeters: { x: number; z: number };
  // Protocol Takeover live readouts
  takeoverPhase: TakeoverPhase;
  takeoverProgressPct: number; // 0..100
  capturedTargetId: string;
}

/* ---------- Subsystem 5: Sensor Fusion + Slew-to-Cue ---------- */
export type CuePrioritySource = 'auto' | 'radar_first' | 'rf_first';
export type SlewToCuePhase =
  | 'SEARCHING'
  | 'CUE_ACQUIRED'
  | 'SLEWING'
  | 'OPTICAL_LOCK'
  | 'FUSED_CONFIRMED';

export type FusionCueSource =
  | 'NONE'
  | 'AESA_RADAR'
  | 'RF_REMOTE_ID'
  | 'RF_DF'
  | 'FUSED_RF_RADAR';

export interface SensorFusionParams {
  enableRF: boolean;
  enableRadar: boolean;
  enableEOIR: boolean;
  slewToCueEnabled: boolean;
  cuePriority: CuePrioritySource;
  autoOpticalZoom: boolean;
  showCoverageVolumes: boolean;
  uavOrbitDistanceM: number; // 80 - 1600 m
  uavAltitudeM: number; // 20 - 1000 m
}

export interface SensorFusionTelemetry {
  phase: SlewToCuePhase;
  activeSensorCount: number;
  contributingSensors: {
    rf: boolean;
    remoteId: boolean;
    radar: boolean;
    eoir: boolean;
  };
  cueSource: FusionCueSource;
  cueAzimuthDeg: number | null;
  cueElevationDeg: number | null;
  cueRangeM: number | null;
  gimbalAzimuthDeg: number;
  gimbalElevationDeg: number;
  slewErrorDeg: number;
  effectiveZoom: number;
  fusedConfidencePct: number;
  cepErrorM: number;
  trackId: string;
  uavDistanceM: number;
  uavAltitudeM: number;
  uavAzimuthDeg: number;
  uavElevationDeg: number;
  uavSpeedMs: number;
  threatLevel: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  aiClassification: string;
  aiConfidencePct: number;
  remoteIdUasId: string | null;
  pilotGeolocated: boolean;
  autonomousSilent: boolean;
  activeMaxRangeM: number;
}

/* ---------- Unified Live Telemetry Snapshot ---------- */
export interface SimulationTelemetry {
  subsystem: SubsystemId;
  activeRadiusM: number;
  uavRelMeters: { x: number; y: number; z: number };
  pilotRelMeters: { x: number; z: number };
  rfSensor: RFSensorTelemetry;
  aesaRadar: AESARadarTelemetry;
  eoIr: EOIRCameraTelemetry;
  rfJammer: RFJammerTelemetry;
  sensorFusion: SensorFusionTelemetry;
  swarm: SwarmSummaryTelemetry;
}
