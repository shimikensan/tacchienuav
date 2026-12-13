import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  FileText,
  Layers,
  MapPin,
  Radar,
  Radio,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  AESARadarParams,
  EOIRCameraParams,
  MapLayerType,
  RFJammerParams,
  RFSensorParams,
  SensorFusionParams,
  SimulationTelemetry,
  StationCoords,
  SubsystemId,
  SwarmConfig,
} from './types/cuas';
import { SceneManager } from './simulators/SceneManager';
import { LeafletMiniMap } from './components/LeafletMiniMap';
import { SpectrumHUD } from './components/SpectrumHUD';
import { ControlPanel } from './components/ControlPanel';
import { TelemetryHistoryChart } from './components/TelemetryHistoryChart';
import { ReportExportModal } from './components/ReportExportModal';
import { CARDINAL_DIRECTION_META, latLngToMetersOffset, xzToAzimuthDeg } from './utils/physics';
import { TacticalAudioEngine } from './utils/tacticalAudio';
import { useTacticalRecorder } from './hooks/useTacticalRecorder';

const HANOI_CENTER: StationCoords = {
  lat: 21.0369,
  lng: 105.8347,
};

const INITIAL_RF_SENSOR: RFSensorParams = {
  antennaType: 'omni',
  sectorAzimuthDeg: 45,
  antennaGainDbi: 6,
  scanBandMHz: '2400',
  sensitivityDbm: -96,
  environment: 'open',
  uavOrbitDistanceM: 460,
  uavAltitudeM: 110,
  remoteIdEnabled: true,
  remoteIdProtocol: 'dji_droneid',
  pilotAzimuthDeg: 215,
  pilotDistanceM: 560,
  uavFlightMode: 'rc_active',
};

const INITIAL_AESA_RADAR: AESARadarParams = {
  arrayConfig: 'rotating-360',
  arrayAzimuthDeg: 40,
  sectorSpanDeg: 120,
  rotationRpm: 24,
  band: 'X',
  weather: 'clear',
  txPowerW: 300,
  antennaGainDb: 30,
  maxElevationDeg: 58,
  uavRcsM2: 0.05,
  enableBirds: true,
  uavOrbitDistanceM: 480,
  uavAltitudeM: 105,
};

const INITIAL_EO_IR: EOIRCameraParams = {
  sensorMode: 'ir_ironbow',
  opticalZoom: 12,
  atmosphere: 'clear',
  targetUavType: 'dji_matrice',
  aiClassifierEnabled: true,
  autoTrack: true,
  manualAzimuthDeg: 40,
  manualElevationDeg: 14,
  lrfEnabled: true,
  uavOrbitDistanceM: 420,
  uavAltitudeM: 100,
};

const INITIAL_RF_JAMMER: RFJammerParams = {
  countermeasureMode: 'jamming',
  txEnabled: false,
  antennaType: 'directional',
  autoTrack: true,
  manualAzimuthDeg: 45,
  beamwidthDeg: 44,
  manualElevationDeg: 15,
  bandRC24: true,
  bandRC58: true,
  bandGNSS: false,
  waveform: 'smart_hopping',
  txPowerW: 45,
  pilotAzimuthDeg: 225,
  pilotDistanceM: 520,
  spoofScenario: 'safe_zone',
  spoofPushDirection: 'N',
  spoofPowerAdvantageDb: 12,
  safeZoneAzimuthDeg: 125,
  safeZoneDistanceM: 320,
  takeoverCommand: 'escort_safe_zone',
  takeoverProtocol: 'ocusync',
  takeoverManualAzDeg: 90,
  takeoverManualDistM: 280,
  takeoverManualAltM: 65,
};

const INITIAL_SENSOR_FUSION: SensorFusionParams = {
  enableRF: true,
  enableRadar: true,
  enableEOIR: true,
  slewToCueEnabled: true,
  cuePriority: 'auto',
  autoOpticalZoom: true,
  showCoverageVolumes: true,
  uavOrbitDistanceM: 460,
  uavAltitudeM: 120,
};

const INITIAL_SWARM: SwarmConfig = {
  enabled: false,
  count: 8,
  formation: 'converging_wave',
  radarMaxChannels: 4,
  jammerSwarmPolicy: 'time_share_slew',
};

const SUBSYSTEM_TABS: { id: SubsystemId; label: string }[] = [
  { id: 'rf-sensor', label: 'Cảm biến RF' },
  { id: 'aesa-radar', label: 'Radar AESA' },
  { id: 'eo-ir', label: 'Camera EO/IR AI' },
  { id: 'sensor-fusion', label: 'Hợp nhất (Fusion)' },
  { id: 'rf-jammer', label: 'Chế áp & Takeover' },
];

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneManagerRef = useRef<SceneManager | null>(null);
  const audioEngineRef = useRef<TacticalAudioEngine | null>(null);

  const [subsystem, setSubsystem] = useState<SubsystemId>('rf-sensor');
  const [urbanMode, setUrbanMode] = useState<boolean>(false);
  const [coords, setCoords] = useState<StationCoords>(HANOI_CENTER);
  const [mapLayer, setMapLayer] = useState<MapLayerType>('dark');
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [audioVolume, setAudioVolume] = useState<number>(0.5);
  const [customUavRelMeters, setCustomUavRelMeters] = useState<{ x: number; z: number } | null>(
    null
  );

  const [rfSensor, setRFSensor] = useState<RFSensorParams>(INITIAL_RF_SENSOR);
  const [aesaRadar, setAESARadar] = useState<AESARadarParams>(INITIAL_AESA_RADAR);
  const [eoIr, setEOIR] = useState<EOIRCameraParams>(INITIAL_EO_IR);
  const [rfJammer, setRFJammer] = useState<RFJammerParams>(INITIAL_RF_JAMMER);
  const [sensorFusion, setSensorFusion] = useState<SensorFusionParams>(INITIAL_SENSOR_FUSION);
  const [swarm, setSwarm] = useState<SwarmConfig>(INITIAL_SWARM);

  const [telemetry, setTelemetry] = useState<SimulationTelemetry | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState<boolean>(false);
  const [chartPaused, setChartPaused] = useState<boolean>(false);

  const {
    sessionStartedAtMs,
    events: tacticalEvents,
    samples: telemetrySamples,
    clearHistory: handleClearTacticalHistory,
  } = useTacticalRecorder(telemetry, subsystem, rfJammer, chartPaused);

  // Initialize Web Audio API Tactical Sound Engine & unlock safely on first user gesture
  useEffect(() => {
    const engine = new TacticalAudioEngine();
    audioEngineRef.current = engine;

    const unlockOnGesture = () => {
      engine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      engine.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioEngineRef.current?.setEnabled(audioEnabled);
  }, [audioEnabled]);

  useEffect(() => {
    audioEngineRef.current?.setVolume(audioVolume);
  }, [audioVolume]);

  // Feed live telemetry snapshots into Web Audio tactical synthesizer
  useEffect(() => {
    if (!telemetry || !audioEnabled) return;
    audioEngineRef.current?.processTelemetry(telemetry, aesaRadar, sensorFusion, rfJammer);
  }, [telemetry, aesaRadar, sensorFusion, rfJammer, audioEnabled]);

  const handleToggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      const engine = audioEngineRef.current;
      if (engine) {
        engine.setEnabled(next);
        if (next) {
          engine.unlock();
          engine.playEnableChime();
        }
      }
      return next;
    });
  }, []);

  // Mount Three.js SceneManager once in dedicated isolated canvas container
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const manager = new SceneManager(
      container,
      {
        subsystem,
        urbanMode,
        coords,
        mapLayer,
        customUavRelMeters,
        rfSensor,
        aesaRadar,
        eoIr,
        rfJammer,
        sensorFusion,
        swarm,
      },
      (snapshot) => {
        setTelemetry(snapshot);
      }
    );

    sceneManagerRef.current = manager;

    return () => {
      manager.dispose();
      sceneManagerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push reactive state changes to SceneManager (triggers GSAP 3D morphs & tile sync)
  useEffect(() => {
    sceneManagerRef.current?.updateConfig({
      subsystem,
      urbanMode,
      coords,
      mapLayer,
      customUavRelMeters,
      rfSensor,
      aesaRadar,
      eoIr,
      rfJammer,
      sensorFusion,
      swarm,
    });
  }, [
    subsystem,
    urbanMode,
    coords,
    mapLayer,
    customUavRelMeters,
    rfSensor,
    aesaRadar,
    eoIr,
    rfJammer,
    sensorFusion,
    swarm,
  ]);

  const handleChangeRFSensor = useCallback((patch: Partial<RFSensorParams>) => {
    if (patch.uavOrbitDistanceM !== undefined) {
      setCustomUavRelMeters(null);
    }
    setRFSensor((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeAESARadar = useCallback((patch: Partial<AESARadarParams>) => {
    if (patch.uavOrbitDistanceM !== undefined) {
      setCustomUavRelMeters(null);
    }
    setAESARadar((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeEOIR = useCallback((patch: Partial<EOIRCameraParams>) => {
    if (patch.uavOrbitDistanceM !== undefined) {
      setCustomUavRelMeters(null);
    }
    setEOIR((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeRFJammer = useCallback((patch: Partial<RFJammerParams>) => {
    setRFJammer((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeSensorFusion = useCallback((patch: Partial<SensorFusionParams>) => {
    if (patch.uavOrbitDistanceM !== undefined) {
      setCustomUavRelMeters(null);
    }
    setSensorFusion((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeSwarm = useCallback((patch: Partial<SwarmConfig>) => {
    setSwarm((prev) => ({ ...prev, ...patch }));
  }, []);

  const handlePlaceUAVOnMap = useCallback(
    (target: StationCoords) => {
      const rel = latLngToMetersOffset(coords.lat, coords.lng, target.lat, target.lng);
      const dist = Math.hypot(rel.x, rel.z);
      const maxPlaceM = 2600;
      const scale = dist > maxPlaceM ? maxPlaceM / dist : 1;
      const clampedX = rel.x * scale;
      const clampedZ = rel.z * scale;
      setCustomUavRelMeters({ x: clampedX, z: clampedZ });
    },
    [coords.lat, coords.lng]
  );

  const handlePlacePilotOnMap = useCallback(
    (target: StationCoords) => {
      const rel = latLngToMetersOffset(coords.lat, coords.lng, target.lat, target.lng);
      const rawDist = Math.hypot(rel.x, rel.z);
      const clampedDistM = Math.round(Math.max(40, Math.min(2500, rawDist)));
      const azDeg = Math.round(xzToAzimuthDeg(rel.x, rel.z));
      setRFSensor((prev) => ({
        ...prev,
        pilotAzimuthDeg: azDeg,
        pilotDistanceM: clampedDistM,
      }));
      setRFJammer((prev) => ({
        ...prev,
        pilotAzimuthDeg: azDeg,
        pilotDistanceM: clampedDistM,
      }));
    },
    [coords.lat, coords.lng]
  );

  const handleResumeUAVOrbit = useCallback(() => {
    setCustomUavRelMeters(null);
  }, []);

  const handleResetCamera = useCallback(() => {
    sceneManagerRef.current?.resetCamera();
  }, []);

  const handleResetUAV = useCallback(() => {
    setCustomUavRelMeters(null);
    sceneManagerRef.current?.resetUAV();
  }, []);

  // Compute crisp live tactical status banner for top-left HUD corner
  const alertInfo = (() => {
    if (!telemetry) return null;
    if (subsystem === 'rf-sensor') {
      if (telemetry.swarm.enabled) {
        if (telemetry.rfSensor.status === 'RF_SILENT') {
          return {
            tone: 'rose',
            title: `NHƯỢC ĐIỂM RF — BẦY ĐÀN ${telemetry.swarm.totalCount} UAV BAY TỰ HÀNH`,
            detail: `0 mW phát xạ · Cảm biến RF & Remote ID bị mù hoàn toàn với cả ${telemetry.swarm.totalCount} mục tiêu`,
          };
        }
        if (rfSensor.remoteIdEnabled && telemetry.swarm.remoteIdDecodedCount > 0) {
          return {
            tone: 'cyan',
            title: `REMOTE ID BẦY ĐÀN — ĐÃ GIẢI MÃ ${telemetry.swarm.remoteIdDecodedCount}/${telemetry.swarm.totalCount} UAV`,
            detail: `Phát hiện RF ${telemetry.swarm.rfDetectedCount}/${telemetry.swarm.totalCount} UAV · Định vị đồng thời các UAV & Pilot`,
          };
        }
        if (telemetry.swarm.rfDetectedCount > 0) {
          return {
            tone: 'cyan',
            title: `PHÁT HIỆN RF BẦY ĐÀN (${telemetry.swarm.rfDetectedCount}/${telemetry.swarm.totalCount} UAV)`,
            detail: `Đang thu tín hiệu vô tuyến bầy đàn · Bật Remote ID đúng băng tần để giải mã từng chiếc`,
          };
        }
      }
      const st = telemetry.rfSensor.status;
      if (st === 'DETECTED') {
        const rid = telemetry.rfSensor.remoteId;
        if (rid.status === 'DECODED') {
          return {
            tone: 'cyan',
            title: `REMOTE ID ĐÃ GIẢI MÃ — ${rid.uasId}`,
            detail: `UAV ${Math.round(telemetry.rfSensor.uavDistanceM)}m (${Math.round(telemetry.rfSensor.uavAzimuthDeg)}°) · Pilot ${Math.round(rid.pilotDistanceM)}m (${Math.round(rid.pilotAzimuthDeg)}°)`,
          };
        }
        return {
          tone: 'cyan',
          title: 'PHÁT HIỆN TÍN HIỆU UAV',
          detail: `DF ${Math.round(telemetry.rfSensor.uavAzimuthDeg)}° · ${telemetry.rfSensor.rxPowerDbm.toFixed(1)} dBm · Cự ly ${Math.round(telemetry.rfSensor.uavDistanceM)} m`,
        };
      }
      if (st === 'CONE_OF_SILENCE') {
        return {
          tone: 'rose',
          title: 'UAV TRONG VÙNG MÙ ĐỈNH ĐẦU',
          detail: `Góc ngẩng ${telemetry.rfSensor.uavElevationDeg.toFixed(0)}° vượt giới hạn ${telemetry.rfSensor.maxElevationDeg.toFixed(0)}°`,
        };
      }
      if (st === 'RF_SILENT') {
        return {
          tone: 'rose',
          title: 'NHƯỢC ĐIỂM RF: UAV BAY TỰ HÀNH (IM LẶNG VÔ TUYẾN)',
          detail: `0 mW phát xạ · Cảm biến RF & Remote ID bị mù dù UAV ở cự ly ${Math.round(telemetry.rfSensor.uavDistanceM)} m — Cần Radar AESA hoặc EO/IR`,
        };
      }
      if (st === 'NLOS_WEAK') {
        return {
          tone: 'amber',
          title: 'SUY HAO DO CHE KHUẤT ĐÔ THỊ (NLOS)',
          detail: `Suy giảm tín hiệu qua vật cản tòa nhà`,
        };
      }
      return null;
    }

    if (subsystem === 'aesa-radar') {
      if (telemetry.swarm.enabled) {
        if (telemetry.swarm.queuedOverflowCount > 0) {
          return {
            tone: 'amber',
            title: `QUÁ TẢI KÊNH RADAR AESA — BẦY ĐÀN ${telemetry.swarm.totalCount} UAV`,
            detail: `Đang khóa ${telemetry.swarm.lockedCount}/${telemetry.swarm.radarMaxChannels} kênh · ${telemetry.swarm.queuedOverflowCount} mục tiêu chờ hàng đợi (Ưu tiên cự ly gần)`,
          };
        }
        if (telemetry.swarm.lockedCount > 0) {
          return {
            tone: 'rose',
            title: `RADAR AESA BÁM BẦY ĐÀN ${telemetry.swarm.lockedCount}/${telemetry.swarm.totalCount} MỤC TIÊU`,
            detail: `Hiệu suất kênh ${telemetry.swarm.lockedCount}/${telemetry.swarm.radarMaxChannels} (${Math.round(telemetry.swarm.channelUtilizationPct)}%) · Lead ${Math.round(telemetry.aesaRadar.uavDistanceM)} m`,
          };
        }
      }
      const st = telemetry.aesaRadar.status;
      if (st === 'TRACKING') {
        return {
          tone: 'rose',
          title: 'KHÓA BÁM MỤC TIÊU AESA',
          detail: `Cự ly ${Math.round(telemetry.aesaRadar.uavDistanceM)} m · Cao ${Math.round(telemetry.aesaRadar.uavAltitudeM)} m · SNR ${telemetry.aesaRadar.snrDb.toFixed(1)} dB`,
        };
      }
      if (st === 'NLOS_BLOCKED') {
        return {
          tone: 'amber',
          title: 'NLOS – MẤT KHÓA DO CHE KHUẤT TÒA NHÀ',
          detail: `Tia Radar bị chặn bởi công trình đô thị`,
        };
      }
      if (st === 'CONE_OF_SILENCE') {
        return {
          tone: 'amber',
          title: 'UAV VÀO VÙNG MÙ HÌNH NÓN ĐỈNH ĐẦU',
          detail: `Góc ngẩng ${telemetry.aesaRadar.uavElevationDeg.toFixed(0)}° > ${aesaRadar.maxElevationDeg}°`,
        };
      }
      return null;
    }

    if (subsystem === 'eo-ir') {
      const st = telemetry.eoIr.status;
      const lrfStr =
        telemetry.eoIr.lrfMeasuredM !== null
          ? `LRF ${Math.round(telemetry.eoIr.lrfMeasuredM)} m`
          : `Cự ly ${Math.round(telemetry.eoIr.uavDistanceM)} m`;
      if (st === 'IDENTIFIED') {
        const aiTitle = eoIr.aiClassifierEnabled
          ? `AI NHẬN DẠNG: ${telemetry.eoIr.aiDetectedClass} (${telemetry.eoIr.aiConfidencePct.toFixed(1)}%)`
          : 'XÁC MINH QUANG – NHIỆT (DRI ID)';
        return {
          tone: 'orange',
          title: aiTitle,
          detail: `${telemetry.eoIr.aiCategory} · ${lrfStr} · ${telemetry.eoIr.thermalSignatureC}°C`,
        };
      }
      if (st === 'RECOGNIZED') {
        const aiTitle = eoIr.aiClassifierEnabled
          ? `AI PHÂN LOẠI SƠ BỘ: ${telemetry.eoIr.aiDetectedClass} (${Math.round(telemetry.eoIr.aiConfidencePct)}%)`
          : 'NHẬN DẠNG MỤC TIÊU EO/IR';
        return {
          tone: 'cyan',
          title: aiTitle,
          detail: `${lrfStr} · Tăng zoom quang học để định danh chính xác model UAV`,
        };
      }
      if (st === 'NLOS_BLOCKED') {
        return {
          tone: 'amber',
          title: 'NLOS – TÒA NHÀ CHE KHUẤT ĐƯỜNG NGẮM',
          detail: `Camera quang học/hồng ngoại bị chắn tầm nhìn trực tiếp`,
        };
      }
      if (st === 'POOR_VISIBILITY') {
        return {
          tone: 'rose',
          title: 'TẦM NHÌN QUANG HỌC QUÁ KÉM',
          detail: `Chuyển sang kênh Hồng ngoại (IR) để xuyên sương mù / ban đêm`,
        };
      }
      return null;
    }

    if (subsystem === 'sensor-fusion') {
      const f = telemetry.sensorFusion;
      const silentTag = f.autonomousSilent ? ' · RF MÙ (Bay tự hành)' : '';
      if (f.phase === 'FUSED_CONFIRMED') {
        return {
          tone: 'cyan',
          title: `FUSION XÁC MINH (${f.activeSensorCount}/3 CẢM BIẾN) — ${f.aiClassification}`,
          detail: `Tin cậy ${f.fusedConfidencePct.toFixed(1)}% · CEP ±${f.cepErrorM.toFixed(1)}m · Slew-to-Cue EO/IR ${f.effectiveZoom}x${silentTag}`,
        };
      }
      if (f.phase === 'OPTICAL_LOCK') {
        return {
          tone: 'cyan',
          title: `SLEW-TO-CUE ĐÃ KHÓA QUANG HỌC — ${f.trackId}`,
          detail: `Cự ly ${Math.round(f.uavDistanceM)}m · Cao ${Math.round(f.uavAltitudeM)}m · CEP ±${f.cepErrorM.toFixed(1)}m${silentTag}`,
        };
      }
      if (f.phase === 'SLEWING') {
        return {
          tone: 'amber',
          title: `SLEW-TO-CUE: ĐANG XOAY CAMERA EO/IR ĐẾN MỤC TIÊU`,
          detail: `Nguồn chỉ thị: ${f.cueSource} · Lệch góc Δθ ${f.slewErrorDeg.toFixed(1)}°${silentTag}`,
        };
      }
      if (f.phase === 'CUE_ACQUIRED') {
        return {
          tone: 'amber',
          title: `PHÁT HIỆN ĐƠN CẢM BIẾN — SẴN SÀNG SLEW-TO-CUE`,
          detail: `Nguồn ${f.cueSource} · Bật Slew-to-Cue để tự động xoay Camera EO/IR xác minh${silentTag}`,
        };
      }
      return null;
    }

    // Electronic Suppression (Jamming / GNSS Spoofing / Cyber Takeover)
    if (telemetry.swarm.enabled && rfJammer.txEnabled) {
      return {
        tone: telemetry.swarm.unsuppressedThreatCount > 0 ? 'amber' : 'cyan',
        title: `CHẾ ÁP BẦY ĐÀN: ${telemetry.swarm.suppressedCount}/${telemetry.swarm.totalCount} UAV VÔ HIỆU`,
        detail: `Còn ${telemetry.swarm.unsuppressedThreatCount} UAV xâm nhập · Đang bám ${telemetry.swarm.activeJamTargetId ?? '---'}`,
      };
    }

    const fs = telemetry.rfJammer.failSafeState;
    if (fs === 'TAKEOVER_CONTROL') {
      const cmdLabel =
        rfJammer.takeoverCommand === 'hover'
          ? 'Treo cố định tại chỗ'
          : rfJammer.takeoverCommand === 'escort_safe_zone'
            ? 'Đang áp giải về Bãi đáp H'
            : 'Đang lái thủ công từ trạm chỉ huy';
      return {
        tone: 'cyan',
        title: `ĐÃ CHIẾM QUYỀN ĐIỀU KHIỂN — ${telemetry.rfJammer.capturedTargetId}`,
        detail: `Cắt kết nối Pilot · ${cmdLabel}`,
      };
    }
    if (
      rfJammer.countermeasureMode === 'takeover' &&
      rfJammer.txEnabled &&
      (telemetry.rfJammer.takeoverPhase === 'SCANNING' ||
        telemetry.rfJammer.takeoverPhase === 'INJECTING')
    ) {
      return {
        tone: 'amber',
        title: `ĐANG KHAI THÁC GIAO THỨC (${Math.round(telemetry.rfJammer.takeoverProgressPct)}%)`,
        detail: `Bơm gói tin ${rfJammer.takeoverProtocol.toUpperCase()} để chiếm phiên điều khiển UAV`,
      };
    }
    if (fs === 'SPOOFED_REDIRECT') {
      return {
        tone: 'purple',
        title: 'GNSS SPOOFING — DẪN DỤ VỀ VÙNG AN TOÀN (H)',
        detail: `Lấn át vệ tinh +${telemetry.rfJammer.spoofMarginDb.toFixed(1)} dB · Đang ép UAV hạ cánh tại bãi H`,
      };
    }
    if (fs === 'SPOOFED_PUSHBACK') {
      const dir = CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection];
      return {
        tone: 'purple',
        title: `GNSS SPOOFING — ĐẨY VỀ HƯỚNG ${dir.shortLabel.toUpperCase()} (${dir.azimuthDeg
          .toString()
          .padStart(3, '0')}°)`,
        detail: `Lấn át vệ tinh +${telemetry.rfJammer.spoofMarginDb.toFixed(1)} dB · Ép UAV bay thoát theo hướng ${dir.label}`,
      };
    }
    if (fs === 'FORCED_LANDING') {
      return {
        tone: 'rose',
        title: 'CHẾ ÁP THÀNH CÔNG — FORCED LANDING',
        detail: `Mất RC + GNSS (J/S +${telemetry.rfJammer.jsRatioDb.toFixed(1)} dB) · UAV hạ cánh cưỡng bức tại chỗ`,
      };
    }
    if (fs === 'RTH') {
      return {
        tone: 'amber',
        title: 'CHẾ ÁP RC — KÍCH HOẠT RTH',
        detail: `Mất sóng điều khiển (J/S +${telemetry.rfJammer.jsRatioDb.toFixed(1)} dB) · UAV quay về vị trí Pilot`,
      };
    }
    if (fs === 'ATTI') {
      return {
        tone: 'purple',
        title: 'CHẾ ÁP GNSS — CHẾ ĐỘ ATTI',
        detail: `Mất định vị vệ tinh (GNSS J/S +${telemetry.rfJammer.gnssJsRatioDb.toFixed(1)} dB) · UAV trôi dạt mất ổn định theo gió`,
      };
    }
    if (
      rfSensor.uavFlightMode === 'autonomous_silent' &&
      rfJammer.txEnabled &&
      fs === 'NORMAL' &&
      (rfJammer.countermeasureMode === 'takeover' ||
        (rfJammer.countermeasureMode === 'jamming' && !rfJammer.bandGNSS))
    ) {
      return {
        tone: 'rose',
        title: 'KHÔNG CÓ KÊNH RC ĐỂ CHẾ ÁP (UAV BAY TỰ HÀNH)',
        detail:
          rfJammer.countermeasureMode === 'takeover'
            ? 'Cyber Takeover thất bại vì UAV cắt liên kết RC — Hãy chuyển sang GNSS Spoofing hoặc Gây nhiễu GNSS'
            : 'Nhiễu RC 2.4/5.8 GHz vô hiệu — Bật băng tần GNSS (1.575 GHz) hoặc GNSS Spoofing để chế áp',
      };
    }
    if (rfJammer.txEnabled && telemetry.rfJammer.isNLOS) {
      return {
        tone: 'amber',
        title: 'CHÙM PHÁT XẠ BỊ CHE KHUẤT (NLOS +18 dB)',
        detail: `Suy hao công trình đô thị làm giảm hiệu quả chế áp`,
      };
    }
    return null;
  })();

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Full-Screen 3D Three.js Tactical Viewport */}
      <div
        ref={viewportRef}
        className="fixed inset-0 z-0 h-full w-full"
        aria-label="Không gian mô phỏng chiến thuật 3D"
      />

      {/* Top Command Navigation Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 h-14 px-3 2xl:px-4 flex items-center justify-between gap-2 2xl:gap-3 border-b border-slate-700/80 bg-slate-900/85 backdrop-blur-md">
        {/* Brand Wordmark */}
        <div
          className="flex items-center gap-1.5 2xl:gap-2 whitespace-nowrap shrink-0"
          title="C-UAS 3D"
        >
          <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0" />
          <h1
            className="text-sm 2xl:text-base font-bold tracking-wider text-slate-100 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            C-UAS 3D
          </h1>
        </div>

        {/* 5 Subsystem Switcher Tabs */}
        <nav
          aria-label="Chuyển đổi phân hệ C-UAS"
          className="flex items-center gap-0.5 2xl:gap-1 p-1 rounded-lg bg-slate-950/85 border border-slate-800 shrink-0"
        >
          {SUBSYSTEM_TABS.map((tab) => {
            const active = subsystem === tab.id;
            const activeStyle =
              tab.id === 'rf-sensor'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                : tab.id === 'aesa-radar'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                  : tab.id === 'eo-ir'
                    ? 'bg-orange-500/20 text-orange-300 border-orange-500/50'
                    : tab.id === 'sensor-fusion'
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/50';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubsystem(tab.id)}
                title={tab.label}
                className={`flex items-center gap-1 2xl:gap-1.5 px-2 2xl:px-2.5 py-1.5 rounded-md text-[11px] 2xl:text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? activeStyle
                    : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {tab.id === 'rf-sensor' && <Radio className="w-3.5 h-3.5 shrink-0" />}
                {tab.id === 'aesa-radar' && <Radar className="w-3.5 h-3.5 shrink-0" />}
                {tab.id === 'eo-ir' && <Camera className="w-3.5 h-3.5 shrink-0" />}
                {tab.id === 'sensor-fusion' && <Layers className="w-3.5 h-3.5 shrink-0" />}
                {tab.id === 'rf-jammer' && <Zap className="w-3.5 h-3.5 shrink-0" />}
                <span>
                  {tab.id === 'eo-ir' ? (
                    <>
                      <span className="hidden 2xl:inline">Camera </span>EO/IR AI
                    </>
                  ) : tab.id === 'sensor-fusion' ? (
                    <>
                      Hợp nhất<span className="hidden 2xl:inline"> (Fusion)</span>
                    </>
                  ) : (
                    tab.label
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right Tactical Actions & Station Coordinates */}
        <div className="flex items-center gap-1.5 2xl:gap-2 shrink-0">
          {/* Web Audio Tactical Synthesizer Toggle + Compact Volume Control */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-700/80 bg-slate-950/75 shrink-0">
            <button
              type="button"
              onClick={handleToggleAudio}
              title={audioEnabled ? 'Tắt âm thanh cảnh báo' : 'Bật âm thanh cảnh báo Web Audio'}
              className={`flex items-center gap-1 text-[11px] 2xl:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                audioEnabled ? 'text-cyan-300 hover:text-cyan-200' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden min-[1720px]:inline">{audioEnabled ? 'Âm thanh' : 'Tắt âm'}</span>
            </button>
            {audioEnabled && (
              <input
                type="range"
                aria-label="Âm lượng cảnh báo chiến thuật"
                min={0.1}
                max={1}
                step={0.05}
                value={audioVolume}
                onChange={(e) => setAudioVolume(Number(e.target.value))}
                className="w-10 2xl:w-12 h-1 accent-cyan-400 cursor-pointer"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => setSwarm((prev) => ({ ...prev, enabled: !prev.enabled }))}
            title="Kích hoạt kịch bản tấn công bầy đàn nhiều UAV đồng thời"
            className={`flex items-center gap-1 2xl:gap-1.5 px-2 2xl:px-2.5 py-1.5 rounded-md text-[11px] 2xl:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              swarm.enabled
                ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
                : 'bg-slate-950/70 border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            <span>
              {swarm.enabled ? (
                `Bầy đàn (${swarm.count})`
              ) : (
                <>
                  Bầy đàn<span className="hidden 2xl:inline"> UAV</span>
                </>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setUrbanMode((v) => !v)}
            title="Bật/tắt môi trường tòa nhà đô thị 3D kiểm tra che khuất tầm nhìn (LOS/NLOS)"
            className={`flex items-center gap-1 2xl:gap-1.5 px-2 2xl:px-2.5 py-1.5 rounded-md text-[11px] 2xl:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              urbanMode
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                : 'bg-slate-950/70 border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Đô thị 3D<span className="hidden 2xl:inline"> (LOS)</span>
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetCamera}
            title="Đặt lại góc nhìn Camera 3D"
            className="flex items-center gap-1 2xl:gap-1.5 px-2 2xl:px-2.5 py-1.5 rounded-md text-[11px] 2xl:text-xs font-medium border border-slate-700/80 bg-slate-950/70 text-slate-300 hover:text-white hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden min-[1720px]:inline">Reset Camera</span>
          </button>

          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            title="Xem & xuất tóm tắt báo cáo tác chiến điện tử (PDF / CSV)"
            className="flex items-center gap-1 2xl:gap-1.5 px-2 2xl:px-2.5 py-1.5 rounded-md text-[11px] 2xl:text-xs font-semibold border border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            <FileText className="w-3.5 h-3.5 shrink-0 text-sky-300" />
            <span>Báo cáo ({tacticalEvents.length})</span>
          </button>

          <div className="hidden min-[1720px]:flex items-center gap-1.5 pl-2 border-l border-slate-700/80 text-[11px] font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
            <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {coords.lat.toFixed(4)}°N, {coords.lng.toFixed(4)}°E
            </span>
          </div>
        </div>
      </header>

      {/* Top-Center Live Tactical Alert Callout (Appears on Active Detection / NLOS / Fail-Safe) */}
      {alertInfo && (
        <div
          role="status"
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-20 max-w-[380px] rounded-lg border px-3 py-2 backdrop-blur-md shadow-xl ${
            alertInfo.tone === 'cyan'
              ? 'border-cyan-500/50 bg-slate-900/85 text-cyan-200'
              : alertInfo.tone === 'rose'
                ? 'border-rose-500/60 bg-slate-900/90 text-rose-200'
                : alertInfo.tone === 'purple'
                  ? 'border-purple-500/60 bg-slate-900/90 text-purple-200'
                  : alertInfo.tone === 'orange'
                    ? 'border-orange-500/60 bg-slate-900/90 text-orange-200'
                    : 'border-amber-500/60 bg-slate-900/90 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-wide">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{alertInfo.title}</span>
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-300">
            {alertInfo.detail}
          </div>
        </div>
      )}

      {/* Bottom-Left: Interactive Leaflet Mini-Map */}
      <LeafletMiniMap
        coords={coords}
        mapLayer={mapLayer}
        subsystem={subsystem}
        rfSensor={rfSensor}
        aesaRadar={aesaRadar}
        eoIr={eoIr}
        rfJammer={rfJammer}
        sensorFusion={sensorFusion}
        telemetry={telemetry}
        uavPinned={customUavRelMeters !== null}
        onSelectCoords={setCoords}
        onPlaceUAV={handlePlaceUAVOnMap}
        onPlacePilot={handlePlacePilotOnMap}
        onResumeUAVOrbit={handleResumeUAVOrbit}
        onChangeMapLayer={setMapLayer}
      />

      {/* Right Collapsible Parameter Panel */}
      <ControlPanel
        subsystem={subsystem}
        collapsed={panelCollapsed}
        onToggleCollapsed={() => setPanelCollapsed((v) => !v)}
        rfSensor={rfSensor}
        onChangeRFSensor={handleChangeRFSensor}
        aesaRadar={aesaRadar}
        onChangeAESARadar={handleChangeAESARadar}
        eoIr={eoIr}
        onChangeEOIR={handleChangeEOIR}
        rfJammer={rfJammer}
        onChangeRFJammer={handleChangeRFJammer}
        sensorFusion={sensorFusion}
        onChangeSensorFusion={handleChangeSensorFusion}
        swarm={swarm}
        onChangeSwarm={handleChangeSwarm}
        telemetry={telemetry}
        onResetUAV={handleResetUAV}
        onSwitchSubsystem={setSubsystem}
      />

      {/* Top-Left: Real-Time Canvas 2D Analysis HUD */}
      <SpectrumHUD
        subsystem={subsystem}
        rfSensor={rfSensor}
        aesaRadar={aesaRadar}
        eoIr={eoIr}
        rfJammer={rfJammer}
        sensorFusion={sensorFusion}
        swarm={swarm}
        telemetry={telemetry}
      />

      {/* Bottom-Center/Right: Real-Time Recharts SNR AESA & J/S History */}
      <TelemetryHistoryChart
        telemetry={telemetry}
        rfJammer={rfJammer}
        panelCollapsed={panelCollapsed}
        samples={telemetrySamples}
        paused={chartPaused}
        onTogglePause={() => setChartPaused((v) => !v)}
        onClearSamples={handleClearTacticalHistory}
      />

      {/* Tactical EW Summary Report Export Modal (PDF / CSV) */}
      <ReportExportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        context={{
          sessionStartedAtMs,
          coords,
          subsystem,
          uavType: eoIr.targetUavType,
          urbanMode,
          rfSensor,
          aesaRadar,
          eoIr,
          rfJammer,
          sensorFusion,
          swarm,
        }}
        events={tacticalEvents}
        samples={telemetrySamples}
        onClearHistory={handleClearTacticalHistory}
      />
    </div>
  );
}
