import { useCallback, useEffect, useRef, useState } from 'react';
import type { RFJammerParams, SimulationTelemetry, SubsystemId } from '../types/cuas';
import type { TacticalEventLogEntry, TelemetryHistorySample } from '../utils/tacticalReport';

const MAX_EVENTS = 250;
const MAX_SAMPLES = 180; // ~72 seconds at 400 ms sampling interval
const SAMPLE_INTERVAL_MS = 400;

function formatClock(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function useTacticalRecorder(
  telemetry: SimulationTelemetry | null,
  subsystem: SubsystemId,
  rfJammer: RFJammerParams,
  pausedSamples: boolean
) {
  const [events, setEvents] = useState<TacticalEventLogEntry[]>([]);
  const [samples, setSamples] = useState<TelemetryHistorySample[]>([]);

  const sessionStartRef = useRef<number>(Date.now());
  const eventSeqRef = useRef<number>(0);
  const sampleSeqRef = useRef<number>(0);
  const lastSampleMsRef = useRef<number>(0);

  const prevEdgeRef = useRef({
    rfStatus: '',
    ridStatus: '',
    swarmRidCount: 0,
    aesaStatus: '',
    swarmLocked: 0,
    swarmQueued: 0,
    eoirStatus: '',
    fusionPhase: '',
    jamTx: false,
    failSafe: 'NORMAL',
    swarmSuppressed: 0,
    subsystem: '' as string,
  });

  // Record 400ms rolling telemetry history samples (shared with Recharts HUD & PDF/CSV reports)
  useEffect(() => {
    if (!telemetry || pausedSamples) return;
    const now = performance.now();
    if (now - lastSampleMsRef.current < SAMPLE_INTERVAL_MS) return;
    lastSampleMsRef.current = now;

    const elapsedSec = Math.max(0, Math.round((Date.now() - sessionStartRef.current) / 1000));
    const mins = Math.floor(elapsedSec / 60);
    const secs = elapsedSec % 60;
    const timeLabel = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const isAutonomousSilent = telemetry.rfSensor.autonomousSilent;
    const useGnssJs =
      rfJammer.countermeasureMode === 'jamming' &&
      rfJammer.bandGNSS &&
      (isAutonomousSilent || (!rfJammer.bandRC24 && !rfJammer.bandRC58));
    const rawJs = useGnssJs ? telemetry.rfJammer.gnssJsRatioDb : telemetry.rfJammer.jsRatioDb;
    const plottedJs =
      rfJammer.txEnabled && (!isAutonomousSilent || useGnssJs)
        ? Number(Math.max(-30, Math.min(55, rawJs)).toFixed(1))
        : null;

    const nextSample: TelemetryHistorySample = {
      seq: ++sampleSeqRef.current,
      timestampMs: Date.now(),
      timeLabel,
      snrDb: Number(telemetry.aesaRadar.snrDb.toFixed(1)),
      jsRatioDb: plottedJs,
      rawJsRatioDb: Number(rawJs.toFixed(1)),
      txEnabled: rfJammer.txEnabled,
      autonomousSilent: isAutonomousSilent,
      distanceM: Math.round(telemetry.aesaRadar.uavDistanceM),
      aesaStatus: telemetry.aesaRadar.status,
      failSafeState: telemetry.rfJammer.failSafeState,
      rfStatus: telemetry.rfSensor.status,
      remoteIdStatus: telemetry.rfSensor.remoteId.status,
    };

    setSamples((prev) => {
      const merged = [...prev, nextSample];
      return merged.length > MAX_SAMPLES ? merged.slice(merged.length - MAX_SAMPLES) : merged;
    });
  }, [
    telemetry,
    rfJammer.txEnabled,
    rfJammer.countermeasureMode,
    rfJammer.bandGNSS,
    rfJammer.bandRC24,
    rfJammer.bandRC58,
    pausedSamples,
  ]);

  // Edge-triggered detection & suppression event logging
  useEffect(() => {
    if (!telemetry) return;

    const nowMs = Date.now();
    const timeLabel = formatClock(nowMs);
    const prev = prevEdgeRef.current;
    const added: TacticalEventLogEntry[] = [];

    const pushEvent = (
      entry: Omit<TacticalEventLogEntry, 'id' | 'timestampMs' | 'timeLabel'>
    ) => {
      added.push({
        id: ++eventSeqRef.current,
        timestampMs: nowMs,
        timeLabel,
        ...entry,
      });
    };

    const snrDb = Number(telemetry.aesaRadar.snrDb.toFixed(1));
    const useGnssJsEvent =
      rfJammer.countermeasureMode === 'jamming' &&
      rfJammer.bandGNSS &&
      (telemetry.rfSensor.autonomousSilent || (!rfJammer.bandRC24 && !rfJammer.bandRC58));
    const jsDb =
      rfJammer.txEnabled && (!telemetry.rfSensor.autonomousSilent || useGnssJsEvent)
        ? Number(
            (useGnssJsEvent
              ? telemetry.rfJammer.gnssJsRatioDb
              : telemetry.rfJammer.jsRatioDb
            ).toFixed(1)
          )
        : null;
    const distM = Math.round(telemetry.aesaRadar.uavDistanceM);
    const azDeg = Math.round(telemetry.aesaRadar.uavAzimuthDeg);
    const altM = Math.round(telemetry.aesaRadar.uavAltitudeM);

    // 1. RF Sensor & Remote ID transitions
    if (telemetry.rfSensor.status !== prev.rfStatus) {
      if (telemetry.rfSensor.status === 'DETECTED') {
        pushEvent({
          category: 'DETECTION',
          severity: 'info',
          subsystem: 'rf-sensor',
          title: 'Phát hiện tín hiệu RF UAV',
          targetLabel: telemetry.swarm.enabled
            ? `Bầy đàn (${telemetry.swarm.rfDetectedCount}/${telemetry.swarm.totalCount})`
            : telemetry.rfSensor.remoteId.uavModel,
          distanceM: telemetry.rfSensor.uavDistanceM,
          azimuthDeg: telemetry.rfSensor.uavAzimuthDeg,
          altitudeM: telemetry.rfSensor.uavAltitudeM,
          snrDb,
          jsRatioDb: jsDb,
          detail: `Rx ${telemetry.rfSensor.rxPowerDbm.toFixed(1)} dBm · Biên SNR +${telemetry.rfSensor.snrMarginDb.toFixed(1)} dB`,
        });
      } else if (telemetry.rfSensor.status === 'RF_SILENT') {
        pushEvent({
          category: 'DETECTION',
          severity: 'warning',
          subsystem: 'rf-sensor',
          title: 'UAV chuyển bay tự hành (Mù RF 0 mW)',
          targetLabel: telemetry.swarm.enabled ? `Bầy đàn ${telemetry.swarm.totalCount} UAV` : 'Mục tiêu đơn',
          distanceM: distM,
          azimuthDeg: azDeg,
          altitudeM: altM,
          snrDb,
          jsRatioDb: null,
          detail: 'Không có phát xạ vô tuyến & Remote ID — Cảm biến RF mất dấu',
        });
      }
      prev.rfStatus = telemetry.rfSensor.status;
    }

    if (telemetry.swarm.enabled) {
      if (
        telemetry.swarm.remoteIdDecodedCount > 0 &&
        telemetry.swarm.remoteIdDecodedCount !== prev.swarmRidCount
      ) {
        pushEvent({
          category: 'DETECTION',
          severity: 'success',
          subsystem: 'rf-sensor',
          title: `Giải mã Remote ID Bầy đàn (${telemetry.swarm.remoteIdDecodedCount}/${telemetry.swarm.totalCount})`,
          targetLabel: `${telemetry.swarm.totalCount} UAV · ${telemetry.rfSensor.remoteId.protocolLabel}`,
          distanceM: distM,
          azimuthDeg: azDeg,
          altitudeM: altM,
          snrDb,
          jsRatioDb: jsDb,
          detail: `Xác định đồng thời tọa độ GPS của ${telemetry.swarm.remoteIdDecodedCount} UAV & các vị trí Pilot`,
        });
      }
      prev.swarmRidCount = telemetry.swarm.remoteIdDecodedCount;
    } else {
      if (
        telemetry.rfSensor.remoteId.status === 'DECODED' &&
        prev.ridStatus !== 'DECODED'
      ) {
        const rid = telemetry.rfSensor.remoteId;
        pushEvent({
          category: 'DETECTION',
          severity: 'success',
          subsystem: 'rf-sensor',
          title: 'Giải mã Remote ID thành công',
          targetLabel: rid.uasId,
          distanceM: telemetry.rfSensor.uavDistanceM,
          azimuthDeg: telemetry.rfSensor.uavAzimuthDeg,
          altitudeM: rid.uavAltM,
          snrDb,
          jsRatioDb: jsDb,
          detail: `${rid.uavModel} · Pilot cách ${Math.round(rid.pilotDistanceM)}m (${Math.round(rid.pilotAzimuthDeg)}°) · CRC ${rid.crcValidPct.toFixed(1)}%`,
        });
      }
      prev.ridStatus = telemetry.rfSensor.remoteId.status;
    }

    // 2. AESA Radar lock / NLOS / Swarm saturation transitions
    if (telemetry.aesaRadar.status !== prev.aesaStatus) {
      if (telemetry.aesaRadar.status === 'TRACKING') {
        pushEvent({
          category: 'DETECTION',
          severity: 'warning',
          subsystem: 'aesa-radar',
          title: 'Radar AESA khóa bám mục tiêu',
          targetLabel: telemetry.swarm.enabled
            ? `Bầy ${telemetry.swarm.lockedCount}/${telemetry.swarm.radarMaxChannels} kênh`
            : telemetry.rfSensor.remoteId.uavModel,
          distanceM: distM,
          azimuthDeg: azDeg,
          altitudeM: altM,
          snrDb,
          jsRatioDb: jsDb,
          detail: `SNR +${snrDb.toFixed(1)} dB · Vận tốc ${telemetry.aesaRadar.uavSpeedMs.toFixed(1)} m/s`,
        });
      } else if (telemetry.aesaRadar.status === 'NLOS_BLOCKED') {
        pushEvent({
          category: 'DETECTION',
          severity: 'info',
          subsystem: 'aesa-radar',
          title: 'Radar AESA mất bám do che khuất đô thị (NLOS)',
          targetLabel: 'Chướng ngại tòa nhà 3D',
          distanceM: distM,
          azimuthDeg: azDeg,
          altitudeM: altM,
          snrDb,
          jsRatioDb: jsDb,
          detail: 'Tín hiệu phản xạ Radar bị chặn đường ngắm thẳng',
        });
      }
      prev.aesaStatus = telemetry.aesaRadar.status;
    }

    if (
      telemetry.swarm.enabled &&
      telemetry.swarm.queuedOverflowCount > 0 &&
      prev.swarmQueued === 0
    ) {
      pushEvent({
        category: 'DETECTION',
        severity: 'critical',
        subsystem: 'aesa-radar',
        title: 'Quá tải kênh bám bắt Radar AESA',
        targetLabel: `${telemetry.swarm.lockedCount}/${telemetry.swarm.radarMaxChannels} kênh · Chờ ${telemetry.swarm.queuedOverflowCount}`,
        distanceM: distM,
        azimuthDeg: azDeg,
        altitudeM: altM,
        snrDb,
        jsRatioDb: jsDb,
        detail: `Số lượng UAV bầy đàn (${telemetry.swarm.totalCount}) vượt giới hạn kênh TWS`,
      });
    }
    prev.swarmQueued = telemetry.swarm.queuedOverflowCount;
    prev.swarmLocked = telemetry.swarm.lockedCount;

    // 3. EO/IR & Sensor Fusion milestones
    if (telemetry.eoIr.status === 'IDENTIFIED' && prev.eoirStatus !== 'IDENTIFIED') {
      pushEvent({
        category: 'DETECTION',
        severity: 'success',
        subsystem: 'eo-ir',
        title: `EO/IR AI định danh ${telemetry.eoIr.aiDetectedClass}`,
        targetLabel: `Tin cậy ${Math.round(telemetry.eoIr.aiConfidencePct)}%`,
        distanceM: telemetry.eoIr.uavDistanceM,
        azimuthDeg: telemetry.eoIr.uavAzimuthDeg,
        altitudeM: telemetry.eoIr.uavAltitudeM,
        snrDb,
        jsRatioDb: jsDb,
        detail: `LRF đo xa: ${
          telemetry.eoIr.lrfMeasuredM !== null ? `${Math.round(telemetry.eoIr.lrfMeasuredM)} m` : '---'
        } · ${telemetry.eoIr.pixelsOnTarget.toFixed(1)} px`,
      });
    }
    prev.eoirStatus = telemetry.eoIr.status;

    if (
      telemetry.sensorFusion.phase === 'FUSED_CONFIRMED' &&
      prev.fusionPhase !== 'FUSED_CONFIRMED'
    ) {
      pushEvent({
        category: 'DETECTION',
        severity: 'success',
        subsystem: 'sensor-fusion',
        title: 'Sensor Fusion xác minh đa cảm biến',
        targetLabel: `${telemetry.sensorFusion.activeSensorCount}/3 cảm biến · ${telemetry.sensorFusion.aiClassification}`,
        distanceM: telemetry.sensorFusion.uavDistanceM,
        azimuthDeg: telemetry.sensorFusion.uavAzimuthDeg,
        altitudeM: telemetry.sensorFusion.uavAltitudeM,
        snrDb,
        jsRatioDb: jsDb,
        detail: `Tin cậy ${telemetry.sensorFusion.fusedConfidencePct.toFixed(1)}% · CEP ±${telemetry.sensorFusion.cepErrorM.toFixed(1)} m`,
      });
    }
    prev.fusionPhase = telemetry.sensorFusion.phase;

    // 4. Electronic Suppression (Jammer TX & Fail-Safe triggers)
    if (rfJammer.txEnabled !== prev.jamTx) {
      pushEvent({
        category: 'SUPPRESSION',
        severity: rfJammer.txEnabled ? 'warning' : 'info',
        subsystem: 'rf-jammer',
        title: rfJammer.txEnabled ? 'Kích hoạt phát xạ chế áp điện tử' : 'Tắt phát xạ chế áp điện tử',
        targetLabel: `${rfJammer.countermeasureMode.toUpperCase()} · ${rfJammer.txPowerW}W`,
        distanceM: distM,
        azimuthDeg: azDeg,
        altitudeM: altM,
        snrDb,
        jsRatioDb: jsDb,
        detail: rfJammer.txEnabled
          ? `Tầm hiệu quả ~${Math.round(telemetry.rfJammer.effectiveRangeM)} m · Anten ${rfJammer.antennaType}`
          : 'Đưa hệ thống chế áp về trạng thái chờ Standby',
      });
      prev.jamTx = rfJammer.txEnabled;
    }

    if (telemetry.rfJammer.failSafeState !== prev.failSafe) {
      const fs = telemetry.rfJammer.failSafeState;
      if (fs !== 'NORMAL') {
        const fsTitleMap: Record<string, string> = {
          RTH: 'Chế áp RC thành công — UAV kích hoạt RTH',
          FORCED_LANDING: 'Chế áp thành công — Hạ cánh cưỡng bức (Forced Landing)',
          ATTI: 'Chế áp GNSS — UAV trôi dạt chế độ ATTI',
          SPOOFED_REDIRECT: 'GNSS Spoofing — Dẫn dụ UAV về Vùng An toàn H',
          SPOOFED_PUSHBACK: 'GNSS Spoofing — Đẩy UAV rời khỏi vùng cấm',
          TAKEOVER_CONTROL: 'Cyber Takeover — Chiếm quyền điều khiển UAV',
        };
        pushEvent({
          category: 'SUPPRESSION',
          severity: 'critical',
          subsystem: 'rf-jammer',
          title: fsTitleMap[fs] ?? `Kích hoạt Fail-Safe: ${fs}`,
          targetLabel: telemetry.rfJammer.capturedTargetId ?? telemetry.rfSensor.remoteId.uavModel,
          distanceM: distM,
          azimuthDeg: azDeg,
          altitudeM: altM,
          snrDb,
          jsRatioDb: jsDb,
          detail:
            fs === 'SPOOFED_REDIRECT' || fs === 'SPOOFED_PUSHBACK'
              ? `Spoof Margin +${telemetry.rfJammer.spoofMarginDb.toFixed(1)} dB`
              : fs === 'TAKEOVER_CONTROL'
                ? `Khai thác giao thức SDR hoàn tất 100%`
                : `Hệ số J/S ${jsDb !== null ? `${jsDb >= 0 ? '+' : ''}${jsDb.toFixed(1)} dB` : '--'}`,
        });
      }
      prev.failSafe = telemetry.rfJammer.failSafeState;
    }

    if (
      telemetry.swarm.enabled &&
      rfJammer.txEnabled &&
      telemetry.swarm.suppressedCount > prev.swarmSuppressed
    ) {
      pushEvent({
        category: 'SUPPRESSION',
        severity: 'critical',
        subsystem: 'rf-jammer',
        title: `Chế áp bầy đàn: ${telemetry.swarm.suppressedCount}/${telemetry.swarm.totalCount} UAV vô hiệu`,
        targetLabel: telemetry.swarm.activeJamTargetId ?? 'Đa mục tiêu',
        distanceM: distM,
        azimuthDeg: azDeg,
        altitudeM: altM,
        snrDb,
        jsRatioDb: jsDb,
        detail: `Còn ${telemetry.swarm.unsuppressedThreatCount} mục tiêu xâm nhập`,
      });
    }
    prev.swarmSuppressed = telemetry.swarm.suppressedCount;
    prev.subsystem = subsystem;

    if (added.length > 0) {
      setEvents((old) => {
        const merged = [...added.reverse(), ...old];
        return merged.length > MAX_EVENTS ? merged.slice(0, MAX_EVENTS) : merged;
      });
    }
  }, [telemetry, subsystem, rfJammer]);

  const clearHistory = useCallback(() => {
    sessionStartRef.current = Date.now();
    eventSeqRef.current = 0;
    sampleSeqRef.current = 0;
    lastSampleMsRef.current = 0;
    setEvents([]);
    setSamples([]);
  }, []);

  return {
    sessionStartedAtMs: sessionStartRef.current,
    events,
    samples,
    clearHistory,
  };
}
