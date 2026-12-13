import type {
  AESABand,
  AESARadarParams,
  AESARadarTelemetry,
  BirdBlip,
  CardinalDirection,
  EOIRCameraParams,
  EOIRCameraTelemetry,
  FusionCueSource,
  RFEnvironment,
  RFJammerParams,
  RFJammerTelemetry,
  RFScanBand,
  RFSensorParams,
  RFSensorTelemetry,
  RemoteIdProtocol,
  RemoteIdStatus,
  RemoteIdTelemetry,
  SensorFusionParams,
  SensorFusionTelemetry,
  SlewToCuePhase,
  StationCoords,
  SwarmConfig,
  SwarmFormation,
  SwarmSummaryTelemetry,
  SwarmTargetTelemetry,
  TakeoverPhase,
  UAVAICandidate,
  UAVFailSafeState,
  UAVFlightMode,
  UAVTargetType,
  WeatherCondition,
} from '../types/cuas';

/**
 * Spatial scale: 1 Three.js world unit = 15 real-world meters.
 * Keeps a 1500m tactical dome at 100 units radius with crisp camera precision.
 */
export const METERS_PER_UNIT = 15;
export const UNITS_PER_METER = 1 / METERS_PER_UNIT;

const SPEED_OF_LIGHT = 299_792_458; // m/s

export function normalizeAngleDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeAngleDeg(a) - normalizeAngleDeg(b));
  return diff > 180 ? 360 - diff : diff;
}

export function signedAngularDiffDeg(target: number, current: number): number {
  return ((target - current + 540) % 360) - 180;
}

/**
 * Convert Three.js (x, z) coordinates to tactical bearing azimuth in degrees:
 * North (-Z) = 0°, East (+X) = 90°, South (+Z) = 180°, West (-X) = 270°.
 */
export function xzToAzimuthDeg(x: number, z: number): number {
  const rad = Math.atan2(x, -z);
  return normalizeAngleDeg((rad * 180) / Math.PI);
}

/**
 * Convert tactical azimuth (deg) and horizontal distance to (x, z).
 */
export function azimuthToXZ(azimuthDeg: number, dist: number): { x: number; z: number } {
  const rad = (azimuthDeg * Math.PI) / 180;
  return {
    x: Math.sin(rad) * dist,
    z: -Math.cos(rad) * dist,
  };
}

/**
 * Earth geographic cardinal directions mapped directly to 3D (x East, -z North)
 * and Leaflet geographic (Lat North, Lng East) coordinates.
 */
export const CARDINAL_DIRECTION_META: Record<
  CardinalDirection,
  {
    code: CardinalDirection;
    label: string;
    shortLabel: string;
    azimuthDeg: number;
    vecX: number;
    vecZ: number;
  }
> = {
  N: { code: 'N', label: 'Bắc (000°)', shortLabel: 'Bắc', azimuthDeg: 0, vecX: 0, vecZ: -1 },
  E: { code: 'E', label: 'Đông (090°)', shortLabel: 'Đông', azimuthDeg: 90, vecX: 1, vecZ: 0 },
  S: { code: 'S', label: 'Nam (180°)', shortLabel: 'Nam', azimuthDeg: 180, vecX: 0, vecZ: 1 },
  W: { code: 'W', label: 'Tây (270°)', shortLabel: 'Tây', azimuthDeg: 270, vecX: -1, vecZ: 0 },
};

/**
 * Convert local meter offset (dx East, dz South) relative to a lat/lng origin
 * into geographic latitude/longitude for Leaflet map synchronization.
 */
export function metersOffsetToLatLng(
  originLat: number,
  originLng: number,
  dxMeters: number,
  dzMeters: number
): [number, number] {
  const dLat = -dzMeters / 111_320;
  const dLng = dxMeters / (111_320 * Math.cos((originLat * Math.PI) / 180));
  return [originLat + dLat, originLng + dLng];
}

/**
 * Inverse of metersOffsetToLatLng: convert a clicked geographic coordinate
 * into local meter offsets (dx East, dz South) relative to the C-UAS station.
 */
export function latLngToMetersOffset(
  originLat: number,
  originLng: number,
  targetLat: number,
  targetLng: number
): { x: number; z: number } {
  const dzMeters = -(targetLat - originLat) * 111_320;
  const cosLat = Math.max(0.05, Math.cos((originLat * Math.PI) / 180));
  const dxMeters = (targetLng - originLng) * 111_320 * cosLat;
  return { x: dxMeters, z: dzMeters };
}

/* ============================================================================
 * SUBSYSTEM 1: RF SENSOR (FRIIS / LOG-DISTANCE PATH LOSS + CONE OF SILENCE)
 * ============================================================================ */

const RF_ENV_EXPONENT: Record<RFEnvironment, number> = {
  open: 2.15,
  suburban: 2.38,
  urban: 2.62,
};

// Realistic C-UAS passive RF link losses: receiver noise figure & wideband sweep loss (~9 dB)
// + RF feeder/filter insertion loss (~5 dB) + UAV airframe shadowing, polarization & fading (~9 dB)
const RF_SYSTEM_LOSS_DB = 23.0;

export function getRFSensorDomeMetrics(params: RFSensorParams) {
  const freqHz = Number(params.scanBandMHz) * 1e6;
  const fspl1m = 20 * Math.log10((4 * Math.PI * freqHz) / SPEED_OF_LIGHT);
  const pathLossExp = RF_ENV_EXPONENT[params.environment];

  const uavEirpDbm = 25;
  const sectorBonusDb = params.antennaType === 'sector' ? 3.5 : 0;
  const totalGainDbi = params.antennaGainDbi + sectorBonusDb;

  const linkBudgetDb =
    uavEirpDbm + totalGainDbi - RF_SYSTEM_LOSS_DB - fspl1m - params.sensitivityDbm;
  const rawRangeM = Math.pow(10, Math.max(0.8, linkBudgetDb) / (10 * pathLossExp));
  const maxRangeM = Math.max(80, Math.min(4500, rawRangeM));

  const gainNorm = Math.max(0, Math.min(1, params.antennaGainDbi / 18));
  const coneOfSilenceHalfAngleDeg = 10 + gainNorm * 52;
  const maxElevationDeg = 90 - coneOfSilenceHalfAngleDeg;
  const verticalBeamwidthDeg = Math.max(12, 76 - gainNorm * 62);

  return {
    maxRangeM,
    fspl1m,
    pathLossExp,
    totalGainDbi,
    uavEirpDbm,
    systemLossDb: RF_SYSTEM_LOSS_DB,
    coneOfSilenceHalfAngleDeg,
    maxElevationDeg,
    verticalBeamwidthDeg,
  };
}

interface RemoteIdProtocolSpec {
  label: string;
  supportedBands: RFScanBand[];
  requiredSnrDb: number;
  packetRateHz: number;
  uasId: string;
  channelForBand: (band: RFScanBand) => string;
}

const REMOTE_ID_SPECS: Record<RemoteIdProtocol, RemoteIdProtocolSpec> = {
  dji_droneid: {
    label: 'DJI DroneID (OcuSync)',
    supportedBands: ['2400', '5800'],
    requiredSnrDb: 3.5,
    packetRateHz: 3.0,
    uasId: '1581F5FKD234A0081',
    channelForBand: (band) => (band === '5800' ? 'OcuSync 5.8G · 5785 MHz' : 'OcuSync 2.4G · 2437 MHz'),
  },
  wifi_nan: {
    label: 'ASTM F3411 (Wi-Fi NAN)',
    supportedBands: ['2400', '5800'],
    requiredSnrDb: 5.0,
    packetRateHz: 1.0,
    uasId: '1789A-ASTM-4F92B',
    channelForBand: (band) => (band === '5800' ? 'Wi-Fi NAN Ch 149 · 5745 MHz' : 'Wi-Fi NAN Ch 6 · 2437 MHz'),
  },
  ble5_lr: {
    label: 'ASTM F3411 (BLE 5 LR)',
    supportedBands: ['2400'],
    requiredSnrDb: 1.5,
    packetRateHz: 1.0,
    uasId: 'BLE5-RID-8C31E',
    channelForBand: () => 'BLE5 Coded PHY · 2426 MHz',
  },
};

export function computeRFSensorPhysics(
  params: RFSensorParams,
  uavPosMeters: { x: number; y: number; z: number },
  isNLOS: boolean,
  pilotPosMeters: { x: number; z: number } = { x: -320, z: 460 },
  stationCoords: StationCoords = { lat: 21.0369, lng: 105.8347 },
  uavSpeedMs = 12,
  uavHeadingDeg = 90,
  uavType: UAVTargetType = 'dji_matrice',
  uavIndex = 0
): RFSensorTelemetry {
  const metrics = getRFSensorDomeMetrics(params);
  const horizDistM = Math.hypot(uavPosMeters.x, uavPosMeters.z);
  const slantDistM = Math.max(5, Math.hypot(horizDistM, uavPosMeters.y));
  const uavAzimuthDeg = xzToAzimuthDeg(uavPosMeters.x, uavPosMeters.z);
  const uavElevationDeg = (Math.atan2(uavPosMeters.y, Math.max(0.1, horizDistM)) * 180) / Math.PI;

  const inConeOfSilence = uavElevationDeg > metrics.maxElevationDeg;
  const sectorHalfAngle = 45;
  const azDelta = angularDiffDeg(uavAzimuthDeg, params.sectorAzimuthDeg);
  const inSector = params.antennaType === 'omni' || azDelta <= sectorHalfAngle;

  let elevPenaltyDb = 0;
  if (inConeOfSilence) {
    elevPenaltyDb = 16 + (uavElevationDeg - metrics.maxElevationDeg) * 0.7;
  } else {
    const ratio = uavElevationDeg / Math.max(1, metrics.maxElevationDeg);
    elevPenaltyDb = ratio * ratio * 3.0;
  }

  let azPenaltyDb = 0;
  if (!inSector) {
    azPenaltyDb = 18 + Math.min(14, (azDelta - sectorHalfAngle) * 0.25);
  }

  const nlosPenaltyDb = isNLOS ? 15 : 0;

  const isAutonomousSilent = params.uavFlightMode === 'autonomous_silent';
  const pathLossDb = metrics.fspl1m + 10 * metrics.pathLossExp * Math.log10(slantDistM);
  const thermalFloorDbm = -114.5 + Math.sin(uavPosMeters.x * 0.13 + uavPosMeters.z * 0.09) * 0.4;
  const rxPowerDbm = isAutonomousSilent
    ? thermalFloorDbm
    : metrics.uavEirpDbm +
      metrics.totalGainDbi -
      metrics.systemLossDb -
      pathLossDb -
      elevPenaltyDb -
      azPenaltyDb -
      nlosPenaltyDb;
  const snrMarginDb = rxPowerDbm - params.sensitivityDbm;

  let status: RFSensorTelemetry['status'] = 'DETECTED';
  if (isAutonomousSilent) {
    status = 'RF_SILENT';
  } else if (inConeOfSilence) {
    status = 'CONE_OF_SILENCE';
  } else if (!inSector) {
    status = 'OUT_OF_SECTOR';
  } else if (isNLOS && snrMarginDb < 0) {
    status = 'NLOS_WEAK';
  } else if (slantDistM > metrics.maxRangeM || snrMarginDb < 0) {
    status = 'OUT_OF_RANGE';
  }

  // Remote ID Broadcast Packet Demodulation (UAV GPS + Operator/Pilot GPS)
  const ridSpec = REMOTE_ID_SPECS[params.remoteIdProtocol] ?? REMOTE_ID_SPECS.dji_droneid;
  const bandCompatible = ridSpec.supportedBands.includes(params.scanBandMHz);

  let ridStatus: RemoteIdStatus = 'DISABLED';
  if (params.remoteIdEnabled) {
    if (isAutonomousSilent) {
      ridStatus = 'NO_SIGNAL';
    } else if (!bandCompatible) {
      ridStatus = 'BAND_MISMATCH';
    } else if (status !== 'DETECTED') {
      ridStatus = 'NO_SIGNAL';
    } else if (snrMarginDb < ridSpec.requiredSnrDb) {
      ridStatus = 'WEAK_SIGNAL';
    } else {
      ridStatus = 'DECODED';
    }
  }

  const [uavLat, uavLng] = metersOffsetToLatLng(
    stationCoords.lat,
    stationCoords.lng,
    uavPosMeters.x,
    uavPosMeters.z
  );
  const [pilotLat, pilotLng] = metersOffsetToLatLng(
    stationCoords.lat,
    stationCoords.lng,
    pilotPosMeters.x,
    pilotPosMeters.z
  );
  const pilotDistanceM = Math.hypot(pilotPosMeters.x, pilotPosMeters.z);
  const pilotAzimuthDeg = xzToAzimuthDeg(pilotPosMeters.x, pilotPosMeters.z);

  const snrAboveReq = Math.max(0, snrMarginDb - ridSpec.requiredSnrDb);
  const crcValidPct =
    ridStatus === 'DECODED'
      ? Math.min(99.9, Math.max(84.5, 84.5 + (1 - Math.exp(-snrAboveReq / 9)) * 15.4))
      : 0;

  const uavModel = UAV_TARGET_SPECS[uavType]?.label ?? 'DJI Matrice RTK';
  const uasId =
    uavIndex <= 0
      ? ridSpec.uasId
      : params.remoteIdProtocol === 'dji_droneid'
        ? `1581F5FKD234A00${String(81 + uavIndex).padStart(2, '0')}`
        : params.remoteIdProtocol === 'wifi_nan'
          ? `1789A-ASTM-4F${(0x92b + uavIndex).toString(16).toUpperCase()}`
          : `BLE5-RID-${(0x8c31 + uavIndex).toString(16).toUpperCase()}E`;

  const remoteId: RemoteIdTelemetry = {
    enabled: params.remoteIdEnabled,
    protocol: params.remoteIdProtocol,
    protocolLabel: ridSpec.label,
    channelLabel: ridSpec.channelForBand(params.scanBandMHz),
    status: ridStatus,
    uasId,
    uavModel,
    uavLat,
    uavLng,
    uavAltM: uavPosMeters.y,
    uavSpeedMs,
    uavHeadingDeg: normalizeAngleDeg(uavHeadingDeg),
    pilotLat,
    pilotLng,
    pilotDistanceM,
    pilotAzimuthDeg,
    pilotRelMeters: pilotPosMeters,
    packetRateHz: ridStatus === 'DECODED' ? ridSpec.packetRateHz : 0,
    crcValidPct,
    requiredSnrDb: ridSpec.requiredSnrDb,
  };

  return {
    maxRangeM: metrics.maxRangeM,
    verticalBeamwidthDeg: metrics.verticalBeamwidthDeg,
    coneOfSilenceHalfAngleDeg: metrics.coneOfSilenceHalfAngleDeg,
    maxElevationDeg: metrics.maxElevationDeg,
    pathLossExponent: metrics.pathLossExp,
    uavDistanceM: slantDistM,
    uavAltitudeM: uavPosMeters.y,
    uavAzimuthDeg,
    uavElevationDeg,
    rxPowerDbm,
    snrMarginDb,
    isNLOS,
    autonomousSilent: isAutonomousSilent,
    status,
    remoteId,
  };
}

/* ============================================================================
 * SUBSYSTEM 2: AESA RADAR (RADAR RANGE EQUATION + WEATHER LOSS + LOS)
 * ============================================================================ */

const AESA_BAND_SPECS: Record<
  AESABand,
  { freqGHz: number; wavelengthM: number; rainLossDb: Record<WeatherCondition, number> }
> = {
  S: {
    freqGHz: 3.0,
    wavelengthM: 0.1,
    rainLossDb: { clear: 0.2, moderate_rain: 0.8, storm: 2.0 },
  },
  X: {
    freqGHz: 9.5,
    wavelengthM: 0.0316,
    rainLossDb: { clear: 0.5, moderate_rain: 4.2, storm: 9.2 },
  },
  Ku: {
    freqGHz: 15.0,
    wavelengthM: 0.02,
    rainLossDb: { clear: 0.9, moderate_rain: 8.4, storm: 16.5 },
  },
};

export function getAESARadarDomeMetrics(params: AESARadarParams) {
  const spec = AESA_BAND_SPECS[params.band];
  const weatherLossDb = spec.rainLossDb[params.weather];

  const ptRatio = params.txPowerW / 250;
  const gLinRatio = Math.pow(10, (params.antennaGainDb - 30) / 10);
  const lambdaRatio = spec.wavelengthM / 0.0316;
  const rcsRatio = params.uavRcsM2 / 0.05;
  const weatherLinLoss = Math.pow(10, weatherLossDb / 10);

  const rFactor = Math.pow(
    (ptRatio * gLinRatio * gLinRatio * Math.pow(lambdaRatio, 0.75) * rcsRatio) / weatherLinLoss,
    0.25
  );
  const maxRangeM = Math.max(180, Math.min(2800, 1080 * rFactor));
  const coneOfSilenceHalfAngleDeg = Math.max(5, 90 - params.maxElevationDeg);

  return {
    maxRangeM,
    coneOfSilenceHalfAngleDeg,
    weatherLossDb,
    wavelengthMm: spec.wavelengthM * 1000,
    freqGHz: spec.freqGHz,
  };
}

export function computeAESARadarPhysics(
  params: AESARadarParams,
  uavPosMeters: { x: number; y: number; z: number },
  uavSpeedMs: number,
  isNLOS: boolean,
  scanAzimuthDeg: number,
  birds: BirdBlip[]
): AESARadarTelemetry {
  const metrics = getAESARadarDomeMetrics(params);
  const horizDistM = Math.hypot(uavPosMeters.x, uavPosMeters.z);
  const slantDistM = Math.max(5, Math.hypot(horizDistM, uavPosMeters.y));
  const uavAzimuthDeg = xzToAzimuthDeg(uavPosMeters.x, uavPosMeters.z);
  const uavElevationDeg = (Math.atan2(uavPosMeters.y, Math.max(0.1, horizDistM)) * 180) / Math.PI;

  const inConeOfSilence = uavElevationDeg > params.maxElevationDeg;
  const sectorHalfAngle =
    params.arrayConfig === 'single-120'
      ? Math.max(15, Math.min(75, params.sectorSpanDeg / 2))
      : 60;
  const isFull360 = params.arrayConfig !== 'single-120';
  const azDelta = angularDiffDeg(uavAzimuthDeg, params.arrayAzimuthDeg);
  const inSector = isFull360 || azDelta <= sectorHalfAngle;

  // Rotating 360° radar maintains Track-While-Scan across 360°, with full peak SNR during main 120° dwell
  // and -3.2 dB hold attenuation between mechanical sweeps; 4-face has +0.8 dB less off-boresight scan loss than 3-face
  let arrayGainOffsetDb = 0;
  if (params.arrayConfig === 'rotating-360') {
    const dwellDelta = angularDiffDeg(uavAzimuthDeg, scanAzimuthDeg);
    arrayGainOffsetDb = dwellDelta <= 60 ? 0 : -3.2;
  } else if (params.arrayConfig === 'quad-360') {
    arrayGainOffsetDb = 0.8;
  }

  const baseSnrDb =
    13 + arrayGainOffsetDb + 40 * Math.log10(metrics.maxRangeM / Math.max(10, slantDistM));
  const snrDb = isNLOS
    ? -25
    : inConeOfSilence || !inSector
      ? Math.min(-6, baseSnrDb - 26)
      : Math.max(-20, Math.min(55, baseSnrDb));

  let status: AESARadarTelemetry['status'] = 'TRACKING';
  if (isNLOS) {
    status = 'NLOS_BLOCKED';
  } else if (inConeOfSilence) {
    status = 'CONE_OF_SILENCE';
  } else if (!inSector) {
    status = 'OUT_OF_SECTOR';
  } else if (slantDistM > metrics.maxRangeM) {
    status = 'OUT_OF_RANGE';
  }

  return {
    maxRangeM: metrics.maxRangeM,
    coneOfSilenceHalfAngleDeg: metrics.coneOfSilenceHalfAngleDeg,
    weatherLossDb: metrics.weatherLossDb,
    wavelengthMm: metrics.wavelengthMm,
    uavDistanceM: slantDistM,
    uavAltitudeM: uavPosMeters.y,
    uavAzimuthDeg,
    uavElevationDeg,
    uavSpeedMs,
    snrDb,
    isNLOS,
    status,
    scanAzimuthDeg,
    birds,
  };
}

/* ============================================================================
 * SUBSYSTEM 3: EO/IR OPTICAL & THERMAL CAMERA (JOHNSON CRITERIA + AI CLASSIFIER)
 * ============================================================================ */

export interface UAVTargetSpec {
  type: UAVTargetType;
  label: string;
  shortLabel: string;
  category: string;
  genericClass: string;
  wingspanM: number;
  thermalTempC: number;
  thermalBoost: number;
  rcsM2: number;
  confusableWith: [UAVTargetType, UAVTargetType];
}

export const UAV_TARGET_SPECS: Record<UAVTargetType, UAVTargetSpec> = {
  dji_mini: {
    type: 'dji_mini',
    label: 'DJI Mini Series',
    shortLabel: 'DJI MINI',
    category: 'Micro Quad · <250g',
    genericClass: 'MICRO MULTI-ROTOR',
    wingspanM: 0.25,
    thermalTempC: 39,
    thermalBoost: 0.8,
    rcsM2: 0.008,
    confusableWith: ['quadcopter', 'dji_matrice'],
  },
  dji_matrice: {
    type: 'dji_matrice',
    label: 'DJI Matrice RTK',
    shortLabel: 'DJI MATRICE',
    category: 'Enterprise Quad · Payload',
    genericClass: 'HEAVY MULTI-ROTOR',
    wingspanM: 0.9,
    thermalTempC: 68,
    thermalBoost: 1.08,
    rcsM2: 0.12,
    confusableWith: ['hexacopter', 'quadcopter'],
  },
  fixed_wing: {
    type: 'fixed_wing',
    label: 'Fixed-Wing UAV',
    shortLabel: 'FIXED-WING',
    category: 'Cánh bằng · Trinh sát tầm xa',
    genericClass: 'FIXED-WING AIRFRAME',
    wingspanM: 1.65,
    thermalTempC: 84,
    thermalBoost: 1.15,
    rcsM2: 0.18,
    confusableWith: ['dji_matrice', 'quadcopter'],
  },
  quadcopter: {
    type: 'quadcopter',
    label: 'Quadcopter FPV',
    shortLabel: 'QUADCOPTER',
    category: 'Tactical X-Frame FPV',
    genericClass: 'MULTI-ROTOR UAV',
    wingspanM: 0.48,
    thermalTempC: 58,
    thermalBoost: 1.0,
    rcsM2: 0.04,
    confusableWith: ['dji_mini', 'dji_matrice'],
  },
  hexacopter: {
    type: 'hexacopter',
    label: 'Hexacopter Heavy',
    shortLabel: 'HEXACOPTER',
    category: '6-Rotor · Chở tải nặng',
    genericClass: 'HEAVY MULTI-ROTOR',
    wingspanM: 1.18,
    thermalTempC: 75,
    thermalBoost: 1.12,
    rcsM2: 0.15,
    confusableWith: ['dji_matrice', 'quadcopter'],
  },
};

export function getEOIRMetrics(params: EOIRCameraParams) {
  const isIR = params.sensorMode !== 'eo';
  const spec = UAV_TARGET_SPECS[params.targetUavType] ?? UAV_TARGET_SPECS.quadcopter;

  // Base 1x horizontal FOV: EO 46°, Thermal LWIR 34°; shrinks inversely with optical zoom
  const baseFovDeg = isIR ? 34 : 46;
  const horizontalFovDeg = Math.max(1.2, baseFovDeg / Math.max(1, params.opticalZoom));
  const verticalFovDeg = horizontalFovDeg * 0.62;

  // Sensor horizontal pixel count (EO Full-HD 1920px vs Cooled/Uncooled LWIR 640px)
  const sensorPixels = isIR ? 640 : 1920;

  // Atmospheric extinction coefficient (km^-1): EO struggles heavily in fog/night; IR penetrates fog & thrives at night
  let extinctionPerKm = 0.25;
  let contrastBase = 100;
  if (params.atmosphere === 'fog') {
    extinctionPerKm = isIR ? 0.55 : 2.35;
    contrastBase = isIR ? 84 : 38;
  } else if (params.atmosphere === 'night') {
    extinctionPerKm = isIR ? 0.18 : 2.9;
    contrastBase = isIR ? 98 : 16;
  }

  if (isIR) {
    contrastBase = Math.min(100, contrastBase * spec.thermalBoost);
  }

  // Johnson Criteria Identification range (~10 pixels across actual UAV characteristic wingspan)
  const fovRad = (horizontalFovDeg * Math.PI) / 180;
  const opticalIdRangeM = (spec.wingspanM * sensorPixels) / (10 * 2 * Math.tan(fovRad / 2));
  const visCapM =
    params.atmosphere === 'clear'
      ? isIR
        ? 1500
        : 1850
      : params.atmosphere === 'fog'
        ? isIR
          ? 1150
          : 340
        : isIR
          ? 1600
          : 180;

  const maxIdentificationRangeM = Math.max(
    140,
    Math.min(1850, Math.min(opticalIdRangeM, visCapM))
  );

  return {
    isIR,
    spec,
    horizontalFovDeg,
    verticalFovDeg,
    sensorPixels,
    extinctionPerKm,
    contrastBase,
    maxIdentificationRangeM,
  };
}

export function computeEOIRPhysics(
  params: EOIRCameraParams,
  uavPosMeters: { x: number; y: number; z: number },
  gimbalAzDeg: number,
  gimbalElevDeg: number,
  isNLOS: boolean
): EOIRCameraTelemetry {
  const m = getEOIRMetrics(params);
  const spec = m.spec;
  const horizDistM = Math.hypot(uavPosMeters.x, uavPosMeters.z);
  const slantDistM = Math.max(8, Math.hypot(horizDistM, uavPosMeters.y));
  const uavAzimuthDeg = xzToAzimuthDeg(uavPosMeters.x, uavPosMeters.z);
  const uavElevationDeg = (Math.atan2(uavPosMeters.y, Math.max(0.1, horizDistM)) * 180) / Math.PI;

  const dAz = signedAngularDiffDeg(uavAzimuthDeg, gimbalAzDeg);
  const dElev = uavElevationDeg - gimbalElevDeg;
  const uavOffsetFovX = dAz / Math.max(0.5, m.horizontalFovDeg / 2);
  const uavOffsetFovY = dElev / Math.max(0.5, m.verticalFovDeg / 2);
  const isInFov = Math.abs(uavOffsetFovX) <= 1.05 && Math.abs(uavOffsetFovY) <= 1.05;

  // Beer-Lambert atmospheric transmittance: T = exp(-beta * R_km)
  const distKm = slantDistM / 1000;
  const transmittance = Math.exp(-m.extinctionPerKm * distKm);
  const contrastScore = Math.max(0, Math.min(100, m.contrastBase * transmittance));

  // Pixels subtended by real UAV wingspan across horizontal sensor plane
  const fovRad = (m.horizontalFovDeg * Math.PI) / 180;
  const angularWidthRad = spec.wingspanM / slantDistM;
  const pixelsOnTarget = Math.max(0.4, (angularWidthRad / fovRad) * m.sensorPixels);

  let status: EOIRCameraTelemetry['status'] = 'IDENTIFIED';
  if (isNLOS) {
    status = 'NLOS_BLOCKED';
  } else if (!isInFov) {
    status = 'OUT_OF_FOV';
  } else if (contrastScore < 18) {
    status = 'POOR_VISIBILITY';
  } else if (pixelsOnTarget >= 10) {
    status = 'IDENTIFIED';
  } else if (pixelsOnTarget >= 4.8) {
    status = 'RECOGNIZED';
  } else {
    status = 'DETECTED';
  }

  const lrfMeasuredM =
    params.lrfEnabled && !isNLOS && isInFov && slantDistM <= 1900 ? slantDistM : null;

  // Real-time EO/IR Vision AI Classifier Softmax Output
  let aiDetectedClass = 'NO TARGET LOCK';
  let aiCategory = 'Chưa khóa mục tiêu';
  let aiConfidencePct = 0;
  let aiTopCandidates: UAVAICandidate[] = [];

  if (status === 'IDENTIFIED' || status === 'RECOGNIZED' || status === 'DETECTED') {
    const pxFactor = Math.min(1, pixelsOnTarget / 22);
    const contrastFactor = Math.min(1, contrastScore / 88);
    // Slight deterministic quality score in [0..1]
    const quality = pxFactor * 0.68 + contrastFactor * 0.32;

    if (status === 'IDENTIFIED') {
      aiDetectedClass = spec.shortLabel;
      aiCategory = spec.category;
      aiConfidencePct = Math.min(99.3, Math.max(76.5, 74 + quality * 25.3));
    } else if (status === 'RECOGNIZED') {
      aiDetectedClass = spec.genericClass;
      aiCategory = `Nghi vấn: ${spec.label}`;
      aiConfidencePct = Math.min(75.5, Math.max(48.0, 44 + quality * 36));
    } else {
      aiDetectedClass = 'AERIAL OBJECT (LOW RES)';
      aiCategory = 'Cần tăng Zoom để nhận diện';
      aiConfidencePct = Math.min(46.0, Math.max(18.0, 16 + quality * 34));
    }

    const rem = Math.max(0.7, 100 - aiConfidencePct);
    const secondPct = Math.round(rem * 0.66 * 10) / 10;
    const thirdPct = Math.max(0.2, Math.round((rem - secondPct) * 10) / 10);

    const [c2Type, c3Type] = spec.confusableWith;
    aiTopCandidates = [
      {
        type: spec.type,
        label: spec.label,
        confidencePct: Math.round(aiConfidencePct * 10) / 10,
      },
      {
        type: c2Type,
        label: UAV_TARGET_SPECS[c2Type].label,
        confidencePct: secondPct,
      },
      {
        type: c3Type,
        label: UAV_TARGET_SPECS[c3Type].label,
        confidencePct: thirdPct,
      },
    ];
  }

  return {
    maxIdentificationRangeM: m.maxIdentificationRangeM,
    horizontalFovDeg: m.horizontalFovDeg,
    verticalFovDeg: m.verticalFovDeg,
    pixelsOnTarget,
    contrastScore,
    gimbalAzimuthDeg: gimbalAzDeg,
    gimbalElevationDeg: gimbalElevDeg,
    uavDistanceM: slantDistM,
    uavAltitudeM: uavPosMeters.y,
    uavAzimuthDeg,
    uavElevationDeg,
    uavOffsetFovX,
    uavOffsetFovY,
    isInFov,
    isNLOS,
    lrfMeasuredM,
    status,
    targetUavType: spec.type,
    aiDetectedClass,
    aiCategory,
    aiConfidencePct,
    aiTopCandidates,
    estimatedWingspanM: spec.wingspanM,
    thermalSignatureC: spec.thermalTempC,
  };
}

/* ============================================================================
 * SUBSYSTEM 4: ELECTRONIC SUPPRESSION (RF JAMMING + GNSS SPOOFING + TAKEOVER)
 * ============================================================================ */

const WAVEFORM_GAIN_DB = {
  barrage: -3.5,
  sweeping: 0.5,
  smart_hopping: 4.5,
};

const JAMMING_JS_THRESHOLD_DB = 3.0;
// Realistic C-UAS electronic warfare margin loss: FHSS/OFDM spread-spectrum processing gain (~16 dB)
// + polarization mismatch & RF feeder/insertion losses (~6 dB)
const JAMMER_SPREAD_SPECTRUM_LOSS_DB = 22.0;
const GNSS_EFFECTIVE_FLOOR_DBM = -57.5; // -130 dBm GPS L1 satellite signal + ~72.5 dB DSSS C/A + multi-constellation tracking margin
const SPOOF_THRESHOLD_DB = 2.0;
const SPOOF_REF_RANGE_M = 360;
const SPOOF_PATH_LOSS_DIVISOR = 26;

export function getRFJammerMetrics(params: RFJammerParams) {
  const jammerPowerDbm = 10 * Math.log10(Math.max(1, params.txPowerW) * 1000);
  const clampedBeamwidthDeg = Math.max(16, Math.min(90, params.beamwidthDeg ?? 44));
  // Narrowing the directional cone concentrates gain (+dBi); widening spreads energy across a broader sector
  const dirGainDbi = Math.max(
    10.0,
    Math.min(18.5, 14.0 + 12.0 * Math.log10(44 / clampedBeamwidthDeg))
  );
  const antennaPeakGainDbi = params.antennaType === 'directional' ? dirGainDbi : 4.0;
  const waveformGainDb = WAVEFORM_GAIN_DB[params.waveform];
  const pilotEirpDbm = 31.0;

  let effectiveRangeM = 750;
  if (params.countermeasureMode === 'jamming') {
    const hasRC = params.bandRC24 || params.bandRC58;
    const hasGNSS = params.bandGNSS;
    const dualBandBonusDb = params.bandRC24 && params.bandRC58 ? 2.5 : 0;

    const advantageDb =
      jammerPowerDbm +
      antennaPeakGainDbi +
      waveformGainDb +
      dualBandBonusDb -
      JAMMER_SPREAD_SPECTRUM_LOSS_DB -
      pilotEirpDbm -
      JAMMING_JS_THRESHOLD_DB;
    const rcRangeM = Math.max(120, Math.min(6500, params.pilotDistanceM * Math.pow(10, advantageDb / 20)));

    const gnssWaveformPenaltyDb =
      params.waveform === 'barrage' ? 0 : params.waveform === 'sweeping' ? -2.0 : -1.5;
    const gnssBudgetDb =
      jammerPowerDbm +
      antennaPeakGainDbi +
      gnssWaveformPenaltyDb -
      6.5 -
      36.39 -
      GNSS_EFFECTIVE_FLOOR_DBM -
      JAMMING_JS_THRESHOLD_DB;
    const gnssRangeM = Math.max(160, Math.min(4500, Math.pow(10, gnssBudgetDb / 20)));

    if (hasRC && hasGNSS) {
      effectiveRangeM = Math.max(rcRangeM, gnssRangeM);
    } else if (hasRC) {
      effectiveRangeM = rcRangeM;
    } else if (hasGNSS) {
      effectiveRangeM = gnssRangeM;
    } else {
      effectiveRangeM = 120;
    }
  } else if (params.countermeasureMode === 'gnss_spoofing') {
    // GNSS Spoofing range synchronized with spoofMarginDb >= SPOOF_THRESHOLD_DB
    const spoofAntOffsetDb = params.antennaType === 'directional' ? dirGainDbi - 14.0 : -6;
    const spoofMarginAboveThresh =
      params.spoofPowerAdvantageDb + spoofAntOffsetDb - SPOOF_THRESHOLD_DB;
    const rawSpoofRangeM =
      SPOOF_REF_RANGE_M * Math.pow(10, spoofMarginAboveThresh / SPOOF_PATH_LOSS_DIVISOR);
    effectiveRangeM = Math.max(160, Math.min(2800, rawSpoofRangeM));
  } else {
    // Protocol Cyber Takeover (SDR packet injection): depends on link margin and directional gain
    const protoFactor =
      params.takeoverProtocol === 'ocusync'
        ? 1.05
        : params.takeoverProtocol === 'mavlink'
          ? 1.18
          : 0.85;
    const txFactor = Math.sqrt(params.txPowerW / 40);
    const antFactor =
      params.antennaType === 'directional'
        ? 1.35 * Math.pow(10, (dirGainDbi - 14.0) / 20)
        : 0.82;
    effectiveRangeM = Math.max(200, Math.min(4500, 680 * protoFactor * txFactor * antFactor));
  }

  return {
    jammerPowerDbm,
    antennaPeakGainDbi,
    waveformGainDb,
    pilotEirpDbm,
    effectiveRangeM,
  };
}

export function computeRFJammerPhysics(
  params: RFJammerParams,
  uavPosMeters: { x: number; y: number; z: number },
  pilotPosMeters: { x: number; z: number },
  aimAzimuthDeg: number,
  isNLOS: boolean,
  sweepPhase: number,
  takeoverProgressPct: number,
  uavFlightMode: UAVFlightMode = 'rc_active',
  aimElevationDeg = 15
): RFJammerTelemetry {
  const isAutonomousSilent = uavFlightMode === 'autonomous_silent';
  const metrics = getRFJammerMetrics(params);

  const jammerToUavDistanceM = Math.max(
    10,
    Math.hypot(uavPosMeters.x, uavPosMeters.y, uavPosMeters.z)
  );
  const pilotToUavDistanceM = Math.max(
    10,
    Math.hypot(
      uavPosMeters.x - pilotPosMeters.x,
      uavPosMeters.y,
      uavPosMeters.z - pilotPosMeters.z
    )
  );

  const uavAzimuthDeg = xzToAzimuthDeg(uavPosMeters.x, uavPosMeters.z);
  const horizDistM = Math.max(0.5 * METERS_PER_UNIT, Math.hypot(uavPosMeters.x, uavPosMeters.z));
  const uavElevationDeg =
    (Math.atan2(uavPosMeters.y - 3.83 * METERS_PER_UNIT, horizDistM) * 180) / Math.PI;

  // True 3D conical off-boresight angle between directional gun axis and UAV line-of-sight
  const uavAzRad = (uavAzimuthDeg * Math.PI) / 180;
  const uavElRad = (uavElevationDeg * Math.PI) / 180;
  const aimAzRad = (aimAzimuthDeg * Math.PI) / 180;
  const aimElRad = (aimElevationDeg * Math.PI) / 180;
  const cosOffBoresight = Math.max(
    -1,
    Math.min(
      1,
      Math.cos(uavElRad) * Math.cos(aimElRad) * Math.cos(uavAzRad - aimAzRad) +
        Math.sin(uavElRad) * Math.sin(aimElRad)
    )
  );
  const aimErrorDeg = (Math.acos(cosOffBoresight) * 180) / Math.PI;
  const beamHalfAngleDeg = Math.max(8, Math.min(45, (params.beamwidthDeg ?? 44) / 2));
  const isAimedAtUav = params.antennaType === 'omni' || aimErrorDeg <= beamHalfAngleDeg;

  let effectiveJammerGainDbi = metrics.antennaPeakGainDbi;
  if (params.antennaType === 'directional') {
    if (aimErrorDeg <= beamHalfAngleDeg) {
      const t = aimErrorDeg / beamHalfAngleDeg;
      effectiveJammerGainDbi = metrics.antennaPeakGainDbi - 3 * t * t;
    } else {
      effectiveJammerGainDbi = -22;
    }
  }

  const fsplJammerUav = 40.23 + 20 * Math.log10(jammerToUavDistanceM);
  const fsplPilotUav = 40.23 + 20 * Math.log10(pilotToUavDistanceM);
  const fsplGnssUav = 36.39 + 20 * Math.log10(jammerToUavDistanceM);
  const nlosPenaltyDb = isNLOS ? 18 : 0;

  const dualBandBonusDb = params.bandRC24 && params.bandRC58 ? 2.5 : 0;
  const pilotSignalAtUavDbm = isAutonomousSilent ? -140 : metrics.pilotEirpDbm - fsplPilotUav;
  const jammerPowerAtUavDbm = params.txEnabled
    ? metrics.jammerPowerDbm +
      effectiveJammerGainDbi +
      metrics.waveformGainDb +
      dualBandBonusDb -
      JAMMER_SPREAD_SPECTRUM_LOSS_DB -
      fsplJammerUav -
      nlosPenaltyDb
    : -135;

  const jsRatioDb =
    params.txEnabled && !isAutonomousSilent ? jammerPowerAtUavDbm - pilotSignalAtUavDbm : -99;

  // Dedicated GNSS L1 (1.575 GHz) link budget against satellite signals (-130 dBm + tracking margin)
  const gnssWaveformPenaltyDb =
    params.waveform === 'barrage' ? 0 : params.waveform === 'sweeping' ? -2.0 : -1.5;
  const gnssJamPowerAtUavDbm = params.txEnabled
    ? metrics.jammerPowerDbm +
      effectiveJammerGainDbi +
      gnssWaveformPenaltyDb -
      6.5 -
      fsplGnssUav -
      nlosPenaltyDb
    : -140;
  const gnssJsRatioDb = params.txEnabled
    ? gnssJamPowerAtUavDbm - GNSS_EFFECTIVE_FLOOR_DBM
    : -99;

  // Safe Zone coordinates in local meters
  const safeZoneRelMeters = azimuthToXZ(params.safeZoneAzimuthDeg, params.safeZoneDistanceM);

  // GNSS Spoofing Margin over true satellite signal (-130 dBm), synchronized with effectiveRangeM:
  // Drops with distance, antenna type offset, -18 dB NLOS penalty, and off-axis directional lobe
  const spoofAntOffsetDb =
    params.antennaType === 'directional' ? metrics.antennaPeakGainDbi - 14.0 : -6;
  const distLossSpoof =
    SPOOF_PATH_LOSS_DIVISOR * Math.log10(Math.max(40, jammerToUavDistanceM) / SPOOF_REF_RANGE_M);
  const offAxisPenalty = isAimedAtUav ? 0 : 18;
  const spoofMarginDb = params.txEnabled
    ? params.spoofPowerAdvantageDb + spoofAntOffsetDb - distLossSpoof - nlosPenaltyDb - offAxisPenalty
    : -30;
  const spoofLocked =
    params.countermeasureMode === 'gnss_spoofing' &&
    params.txEnabled &&
    spoofMarginDb >= SPOOF_THRESHOLD_DB;

  // Protocol Takeover eligibility & phase (impossible against RF-silent autonomous UAV with no RC link)
  const inTakeoverRange =
    !isAutonomousSilent &&
    params.countermeasureMode === 'takeover' &&
    params.txEnabled &&
    isAimedAtUav &&
    !isNLOS &&
    jammerToUavDistanceM <= metrics.effectiveRangeM;

  let takeoverPhase: TakeoverPhase = 'IDLE';
  if (params.countermeasureMode === 'takeover' && params.txEnabled) {
    if (isAutonomousSilent || isNLOS || !isAimedAtUav || jammerToUavDistanceM > metrics.effectiveRangeM) {
      takeoverPhase = 'BLOCKED';
    } else if (takeoverProgressPct >= 100) {
      takeoverPhase = 'HIJACKED';
    } else if (takeoverProgressPct >= 42) {
      takeoverPhase = 'INJECTING';
    } else {
      takeoverPhase = 'SCANNING';
    }
  }

  let isJammingEffective = false;
  let rcEffective = false;
  let gnssEffective = false;
  let failSafeState: UAVFailSafeState = 'NORMAL';

  if (params.countermeasureMode === 'jamming') {
    const hasRC = !isAutonomousSilent && (params.bandRC24 || params.bandRC58);
    const hasGNSS = params.bandGNSS;

    rcEffective = params.txEnabled && hasRC && jsRatioDb >= JAMMING_JS_THRESHOLD_DB;
    gnssEffective =
      params.txEnabled && hasGNSS && isAimedAtUav && gnssJsRatioDb >= JAMMING_JS_THRESHOLD_DB;

    if (rcEffective && gnssEffective) {
      isJammingEffective = true;
      failSafeState = 'FORCED_LANDING';
    } else if (rcEffective) {
      isJammingEffective = true;
      failSafeState = 'RTH';
    } else if (gnssEffective) {
      isJammingEffective = true;
      failSafeState = 'ATTI';
    }
  } else if (params.countermeasureMode === 'gnss_spoofing') {
    gnssEffective = spoofLocked;
    isJammingEffective = spoofLocked;
    if (spoofLocked) {
      failSafeState =
        params.spoofScenario === 'safe_zone' ? 'SPOOFED_REDIRECT' : 'SPOOFED_PUSHBACK';
    }
  } else if (params.countermeasureMode === 'takeover') {
    rcEffective = inTakeoverRange && takeoverProgressPct >= 100;
    isJammingEffective = rcEffective;
    if (isJammingEffective) {
      failSafeState = 'TAKEOVER_CONTROL';
    }
  }

  const capturedTargetId =
    params.takeoverProtocol === 'ocusync'
      ? 'DJI-O3-7A4F'
      : params.takeoverProtocol === 'mavlink'
        ? 'MAV-SYS-01'
        : 'UAV-AP-88C2';

  return {
    countermeasureMode: params.countermeasureMode,
    effectiveRangeM: metrics.effectiveRangeM,
    jsRatioDb,
    gnssJsRatioDb,
    rcEffective,
    gnssEffective,
    jammerPowerAtUavDbm,
    pilotSignalAtUavDbm,
    jammerToUavDistanceM,
    pilotToUavDistanceM,
    uavAltitudeM: uavPosMeters.y,
    uavAzimuthDeg,
    aimAzimuthDeg,
    aimElevationDeg,
    isAimedAtUav,
    isNLOS,
    nlosPenaltyDb,
    isJammingEffective,
    failSafeState,
    sweepPhase,
    spoofMarginDb,
    spoofLocked,
    spoofCodeOffsetChips: spoofLocked ? 1.45 : 0,
    safeZoneRelMeters,
    takeoverPhase,
    takeoverProgressPct,
    capturedTargetId,
  };
}

/* ============================================================================
 * SUBSYSTEM 5: MULTI-SENSOR FUSION & SLEW-TO-CUE ENGINE
 * ============================================================================ */

export interface FusionCueResult {
  cueSource: FusionCueSource;
  cueAzimuthDeg: number | null;
  cueElevationDeg: number | null;
  cueRangeM: number | null;
  rfActive: boolean;
  remoteIdActive: boolean;
  radarActive: boolean;
}

export function computeSensorFusionCue(
  fusionParams: SensorFusionParams,
  rfTelem: RFSensorTelemetry,
  aesaTelem: AESARadarTelemetry,
  elapsedSec: number
): FusionCueResult {
  const rfActive = fusionParams.enableRF && rfTelem.status === 'DETECTED';
  const remoteIdActive = rfActive && rfTelem.remoteId.status === 'DECODED';
  const radarActive = fusionParams.enableRadar && aesaTelem.status === 'TRACKING';

  if (!rfActive && !radarActive) {
    return {
      cueSource: 'NONE',
      cueAzimuthDeg: null,
      cueElevationDeg: null,
      cueRangeM: null,
      rfActive: false,
      remoteIdActive: false,
      radarActive: false,
    };
  }

  // Determine active cue source based on operator priority & sensor availability
  let cueSource: FusionCueSource = 'NONE';
  if (radarActive && rfActive) {
    if (fusionParams.cuePriority === 'radar_first') {
      cueSource = 'AESA_RADAR';
    } else if (fusionParams.cuePriority === 'rf_first') {
      cueSource = remoteIdActive ? 'RF_REMOTE_ID' : 'RF_DF';
    } else {
      cueSource = 'FUSED_RF_RADAR';
    }
  } else if (radarActive) {
    cueSource = 'AESA_RADAR';
  } else if (remoteIdActive) {
    cueSource = 'RF_REMOTE_ID';
  } else {
    cueSource = 'RF_DF';
  }

  // Cue coordinates: AESA Radar / Remote ID give true 3D cues; RF-DF gives accurate bearing + narrow elevation scan cue
  let cueAzimuthDeg: number;
  let cueElevationDeg: number;
  let cueRangeM: number | null;

  if (cueSource === 'AESA_RADAR' || cueSource === 'FUSED_RF_RADAR') {
    cueAzimuthDeg = aesaTelem.uavAzimuthDeg;
    cueElevationDeg = aesaTelem.uavElevationDeg;
    cueRangeM = aesaTelem.uavDistanceM;
  } else if (cueSource === 'RF_REMOTE_ID') {
    cueAzimuthDeg = rfTelem.uavAzimuthDeg;
    cueElevationDeg = rfTelem.uavElevationDeg;
    cueRangeM = rfTelem.uavDistanceM;
  } else {
    // RF DF bearing-only cue: slight elevation search oscillation (+/- 2.2 deg) on the DF bearing
    cueAzimuthDeg = rfTelem.uavAzimuthDeg;
    cueElevationDeg = Math.max(
      2,
      Math.min(82, rfTelem.uavElevationDeg + Math.sin(elapsedSec * 2.4) * 2.2)
    );
    cueRangeM = rfTelem.uavDistanceM;
  }

  return {
    cueSource,
    cueAzimuthDeg,
    cueElevationDeg,
    cueRangeM,
    rfActive,
    remoteIdActive,
    radarActive,
  };
}

export function computeSensorFusionPhysics(
  fusionParams: SensorFusionParams,
  cue: FusionCueResult,
  rfTelem: RFSensorTelemetry,
  aesaTelem: AESARadarTelemetry,
  eoIrTelem: EOIRCameraTelemetry,
  gimbalAzimuthDeg: number,
  gimbalElevationDeg: number,
  effectiveZoom: number,
  uavPosMeters: { x: number; y: number; z: number },
  uavSpeedMs: number
): SensorFusionTelemetry {
  const horizDistM = Math.hypot(uavPosMeters.x, uavPosMeters.z);
  const uavDistanceM = Math.max(5, Math.hypot(horizDistM, uavPosMeters.y));
  const uavAzimuthDeg = xzToAzimuthDeg(uavPosMeters.x, uavPosMeters.z);
  const uavElevationDeg = (Math.atan2(uavPosMeters.y, Math.max(0.1, horizDistM)) * 180) / Math.PI;

  const eoirActive =
    fusionParams.enableEOIR &&
    (eoIrTelem.status === 'IDENTIFIED' ||
      eoIrTelem.status === 'RECOGNIZED' ||
      eoIrTelem.status === 'DETECTED');

  const activeSensorCount =
    (cue.rfActive ? 1 : 0) + (cue.radarActive ? 1 : 0) + (eoirActive ? 1 : 0);

  // Angular slew error between current EO/IR gimbal axis and active cue
  const slewErrorDeg =
    cue.cueAzimuthDeg !== null && cue.cueElevationDeg !== null
      ? Math.hypot(
          angularDiffDeg(gimbalAzimuthDeg, cue.cueAzimuthDeg),
          gimbalElevationDeg - cue.cueElevationDeg
        )
      : 0;

  // Determine Slew-to-Cue operational phase
  let phase: SlewToCuePhase = 'SEARCHING';
  if (activeSensorCount === 0) {
    phase = 'SEARCHING';
  } else if (eoirActive && (cue.rfActive || cue.radarActive)) {
    phase =
      (cue.rfActive && cue.radarActive) || eoIrTelem.status === 'IDENTIFIED'
        ? 'FUSED_CONFIRMED'
        : 'OPTICAL_LOCK';
  } else if (eoirActive) {
    phase = 'OPTICAL_LOCK';
  } else if (fusionParams.slewToCueEnabled && fusionParams.enableEOIR && cue.cueSource !== 'NONE') {
    phase = 'SLEWING';
  } else {
    phase = 'CUE_ACQUIRED';
  }

  // Weighted Bayesian/Kalman track confidence & Circular Error Probable (CEP in meters)
  let cepErrorM = 120;
  let fusedConfidencePct = 0;

  if (activeSensorCount > 0) {
    // Information precision accumulation (inverse variance weighting: 1 / sigma^2)
    let invVar = 0;
    let confAccum = 1; // 1 - prod(1 - p_i)

    if (cue.rfActive) {
      const sigmaRf = cue.remoteIdActive ? 6.5 : Math.max(18, uavDistanceM * 0.065);
      invVar += 1 / (sigmaRf * sigmaRf);
      const pRf = cue.remoteIdActive ? 0.84 : 0.62;
      confAccum *= 1 - pRf;
    }
    if (cue.radarActive) {
      const snrFactor = Math.max(0.55, Math.min(1.4, 24 / Math.max(8, aesaTelem.snrDb + 10)));
      const sigmaRadar = Math.max(2.8, 5.2 * snrFactor);
      invVar += 1 / (sigmaRadar * sigmaRadar);
      const pRadar = aesaTelem.snrDb >= 15 ? 0.86 : 0.75;
      confAccum *= 1 - pRadar;
    }
    if (eoirActive) {
      const sigmaEoir =
        eoIrTelem.lrfMeasuredM !== null
          ? 1.5
          : eoIrTelem.status === 'IDENTIFIED'
            ? 2.8
            : 4.5;
      invVar += 1 / (sigmaEoir * sigmaEoir);
      const pEoir =
        eoIrTelem.status === 'IDENTIFIED'
          ? Math.max(0.88, eoIrTelem.aiConfidencePct / 100)
          : eoIrTelem.status === 'RECOGNIZED'
            ? 0.78
            : 0.64;
      confAccum *= 1 - pEoir;
    }

    cepErrorM = Math.max(0.8, Math.min(95, 1 / Math.sqrt(Math.max(1e-6, invVar))));
    fusedConfidencePct = Math.min(99.8, Math.max(0, (1 - confAccum) * 100));
  }

  let threatLevel: SensorFusionTelemetry['threatLevel'] = 'NONE';
  if (activeSensorCount > 0) {
    if (uavDistanceM <= 300) threatLevel = 'CRITICAL';
    else if (uavDistanceM <= 650) threatLevel = 'HIGH';
    else if (uavDistanceM <= 1150) threatLevel = 'MEDIUM';
    else threatLevel = 'LOW';
  }

  const activeMaxRangeM = Math.max(
    fusionParams.enableRF ? rfTelem.maxRangeM : 0,
    fusionParams.enableRadar ? aesaTelem.maxRangeM : 0,
    fusionParams.enableEOIR ? eoIrTelem.maxIdentificationRangeM : 0,
    600
  );

  const aiClassification = eoirActive
    ? eoIrTelem.aiDetectedClass
    : cue.remoteIdActive
      ? rfTelem.remoteId.uavModel
      : cue.radarActive
        ? 'UAV (Micro-Doppler)'
        : cue.rfActive
          ? 'Nguồn phát RF UAV'
          : 'Đang trinh sát...';

  const aiConfidencePct = eoirActive
    ? eoIrTelem.aiConfidencePct
    : cue.remoteIdActive
      ? rfTelem.remoteId.crcValidPct
      : fusedConfidencePct;

  return {
    phase,
    activeSensorCount,
    contributingSensors: {
      rf: cue.rfActive,
      remoteId: cue.remoteIdActive,
      radar: cue.radarActive,
      eoir: eoirActive,
    },
    cueSource: cue.cueSource,
    cueAzimuthDeg: cue.cueAzimuthDeg,
    cueElevationDeg: cue.cueElevationDeg,
    cueRangeM: cue.cueRangeM,
    gimbalAzimuthDeg,
    gimbalElevationDeg,
    slewErrorDeg,
    effectiveZoom,
    fusedConfidencePct,
    cepErrorM,
    trackId: activeSensorCount > 0 ? 'FUS-TRK-01' : '--',
    uavDistanceM,
    uavAltitudeM: uavPosMeters.y,
    uavAzimuthDeg,
    uavElevationDeg,
    uavSpeedMs,
    threatLevel,
    aiClassification,
    aiConfidencePct,
    remoteIdUasId: cue.remoteIdActive ? rfTelem.remoteId.uasId : null,
    pilotGeolocated: cue.remoteIdActive,
    autonomousSilent: rfTelem.autonomousSilent,
    activeMaxRangeM,
  };
}

/* ============================================================================
 * SUBSYSTEM 6: UAV SWARM FORMATION & AESA / JAMMER CHANNEL ALLOCATION ENGINE
 * ============================================================================ */

export function getSwarmDroneTargetPosU(
  index: number,
  totalCount: number,
  formation: SwarmFormation,
  baseRadiusU: number,
  baseAltU: number,
  baseAngleRad: number,
  elapsedSec: number
): { x: number; y: number; z: number } {
  const safeCount = Math.max(1, totalCount);
  const altWave = ((index % 3) - 1) * 1.35 + Math.sin(elapsedSec * 1.6 + index * 1.1) * 0.35;
  const y = Math.max(2.0, baseAltU + altWave);

  if (index === 0) {
    // Lead UAV (#1) stays on the nominal formation anchor
    return {
      x: Math.sin(baseAngleRad) * baseRadiusU,
      y,
      z: -Math.cos(baseAngleRad) * baseRadiusU,
    };
  }

  let angleRad = baseAngleRad;
  let radiusU = baseRadiusU;

  if (formation === 'converging_wave') {
    // 360-degree multi-azimuth encirclement with staggered radial echelons
    const angleStep = (Math.PI * 2) / safeCount;
    angleRad = baseAngleRad + index * angleStep + Math.sin(elapsedSec * 0.55 + index) * 0.08;
    const tierOffset = (index % 3) * 0.16 - 0.12;
    radiusU = Math.max(8, baseRadiusU * (1 + tierOffset));
  } else if (formation === 'pincer_flank') {
    // Dual-wing pincer maneuver split +/-58 deg across two flanks
    const side = index % 2 === 1 ? 1 : -1;
    const rank = Math.ceil(index / 2);
    angleRad =
      baseAngleRad +
      side * (1.02 + (rank - 1) * 0.16) +
      Math.sin(elapsedSec * 0.7 + index * 0.8) * 0.06;
    radiusU = Math.max(8, baseRadiusU * (0.88 + ((rank - 1) % 3) * 0.14));
  } else {
    // Saturated corridor V-wedge assault concentrated inside ~36-degree sector
    const side = index % 2 === 1 ? 1 : -1;
    const rank = Math.ceil(index / 2);
    angleRad = baseAngleRad + side * rank * 0.115;
    radiusU = Math.max(8, baseRadiusU * (0.94 + rank * 0.12));
  }

  return {
    x: Math.sin(angleRad) * radiusU,
    y,
    z: -Math.cos(angleRad) * radiusU,
  };
}

export interface SwarmDroneEvalInput {
  id: string;
  posMeters: { x: number; y: number; z: number };
  speedMs: number;
  headingDeg: number;
  isNLOS: boolean;
  takeoverProgressPct: number;
}

export function getSwarmDronePilotPosMeters(
  index: number,
  basePilotPosMeters: { x: number; z: number }
): { x: number; z: number } {
  const cell = index % 3;
  if (cell === 0) {
    return basePilotPosMeters;
  }
  if (cell === 1) {
    return {
      x: basePilotPosMeters.x + 155,
      z: basePilotPosMeters.z - 120,
    };
  }
  return {
    x: basePilotPosMeters.x - 165,
    z: basePilotPosMeters.z - 105,
  };
}

export function computeSwarmSummary(
  swarmCfg: SwarmConfig,
  drones: SwarmDroneEvalInput[],
  aesaParams: AESARadarParams,
  scanAzimuthDeg: number,
  jammerParams: RFJammerParams,
  pilotPosMeters: { x: number; z: number },
  aimAzimuthDeg: number,
  sweepPhase: number,
  rfParams: RFSensorParams,
  stationCoords: StationCoords,
  uavType: UAVTargetType,
  activeJamTargetId: string | null,
  aimElevationDeg = 15
): SwarmSummaryTelemetry {
  if (!swarmCfg.enabled || drones.length === 0) {
    return {
      enabled: false,
      totalCount: 0,
      detectedCount: 0,
      lockedCount: 0,
      queuedOverflowCount: 0,
      radarMaxChannels: swarmCfg.radarMaxChannels,
      channelUtilizationPct: 0,
      rfDetectedCount: 0,
      remoteIdDecodedCount: 0,
      suppressedCount: 0,
      unsuppressedThreatCount: 0,
      activeJamTargetId: null,
      targets: [],
    };
  }

  const rawTargets: SwarmTargetTelemetry[] = drones.map((d, idx) => {
    const dronePilotMeters = getSwarmDronePilotPosMeters(idx, pilotPosMeters);
    const rf = computeRFSensorPhysics(
      rfParams,
      d.posMeters,
      d.isNLOS,
      dronePilotMeters,
      stationCoords,
      d.speedMs,
      d.headingDeg,
      uavType,
      idx
    );
    const radar = computeAESARadarPhysics(
      aesaParams,
      d.posMeters,
      d.speedMs,
      d.isNLOS,
      scanAzimuthDeg,
      []
    );
    const jam = computeRFJammerPhysics(
      jammerParams,
      d.posMeters,
      dronePilotMeters,
      aimAzimuthDeg,
      d.isNLOS,
      sweepPhase,
      d.takeoverProgressPct,
      rfParams.uavFlightMode,
      aimElevationDeg
    );

    const threatScore =
      (1 / Math.max(30, radar.uavDistanceM)) * 1000 * (jam.isJammingEffective ? 0.35 : 1.0);

    return {
      id: d.id,
      relMeters: d.posMeters,
      distanceM: radar.uavDistanceM,
      azimuthDeg: radar.uavAzimuthDeg,
      elevationDeg: radar.uavElevationDeg,
      snrDb: radar.snrDb,
      isNLOS: d.isNLOS,
      radarStatus: radar.status,
      radarChannelSlot: null,
      radarChannelState: 'UNDETECTED',
      rfStatus: rf.status,
      rfRxPowerDbm: rf.rxPowerDbm,
      rfSnrMarginDb: rf.snrMarginDb,
      remoteIdStatus: rf.remoteId.status,
      remoteIdUasId: rf.remoteId.uasId,
      remoteIdUavLat: rf.remoteId.uavLat,
      remoteIdUavLng: rf.remoteId.uavLng,
      remoteIdPilotRelMeters: dronePilotMeters,
      remoteIdPilotLat: rf.remoteId.pilotLat,
      remoteIdPilotLng: rf.remoteId.pilotLng,
      remoteIdPilotDistanceM: rf.remoteId.pilotDistanceM,
      remoteIdPilotAzimuthDeg: rf.remoteId.pilotAzimuthDeg,
      remoteIdCrcValidPct: rf.remoteId.crcValidPct,
      jammerEffective: jam.isJammingEffective,
      failSafeState: jam.failSafeState,
      threatScore,
    };
  });

  // Allocate AESA T/R beam-steering track channels to highest-priority detected threats
  const detectedIndices = rawTargets
    .map((t, idx) => ({ idx, t }))
    .filter(({ t }) => t.radarStatus === 'TRACKING')
    .sort((a, b) => a.t.distanceM - b.t.distanceM);

  const maxCh = Math.max(1, swarmCfg.radarMaxChannels);
  let lockedCount = 0;
  let queuedOverflowCount = 0;

  detectedIndices.forEach(({ idx }, rank) => {
    if (rank < maxCh) {
      rawTargets[idx].radarChannelSlot = rank + 1;
      rawTargets[idx].radarChannelState = 'LOCKED';
      lockedCount += 1;
    } else {
      rawTargets[idx].radarChannelSlot = null;
      rawTargets[idx].radarChannelState = 'SATURATED_QUEUE';
      queuedOverflowCount += 1;
    }
  });

  const detectedCount = detectedIndices.length;
  const rfDetectedCount = rawTargets.filter((t) => t.rfStatus === 'DETECTED').length;
  const remoteIdDecodedCount = rawTargets.filter((t) => t.remoteIdStatus === 'DECODED').length;
  const suppressedCount = rawTargets.filter((t) => t.jammerEffective).length;
  const unsuppressedThreatCount = rawTargets.length - suppressedCount;
  const channelUtilizationPct = Math.min(100, (lockedCount / maxCh) * 100);

  return {
    enabled: true,
    totalCount: rawTargets.length,
    detectedCount,
    lockedCount,
    queuedOverflowCount,
    radarMaxChannels: maxCh,
    channelUtilizationPct,
    rfDetectedCount,
    remoteIdDecodedCount,
    suppressedCount,
    unsuppressedThreatCount,
    activeJamTargetId,
    targets: rawTargets,
  };
}
