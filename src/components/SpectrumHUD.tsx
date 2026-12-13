import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  Radar,
  Radio,
  Satellite,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import type {
  AESARadarParams,
  EOIRCameraParams,
  RFJammerParams,
  RFSensorParams,
  SensorFusionParams,
  SimulationTelemetry,
  SubsystemId,
  SwarmConfig,
} from '../types/cuas';
import { CARDINAL_DIRECTION_META } from '../utils/physics';

interface SpectrumHUDProps {
  subsystem: SubsystemId;
  rfSensor: RFSensorParams;
  aesaRadar: AESARadarParams;
  eoIr: EOIRCameraParams;
  rfJammer: RFJammerParams;
  sensorFusion: SensorFusionParams;
  swarm: SwarmConfig;
  telemetry: SimulationTelemetry | null;
}

const RF_STATUS_LABEL: Record<string, { text: string; colorClass: string }> = {
  DETECTED: { text: 'ĐÃ PHÁT HIỆN UAV', colorClass: 'text-cyan-300' },
  RF_SILENT: { text: 'MÙ RF – UAV BAY TỰ HÀNH', colorClass: 'text-rose-400' },
  CONE_OF_SILENCE: { text: 'VÙNG MÙ ĐỈNH ĐẦU', colorClass: 'text-rose-400' },
  OUT_OF_RANGE: { text: 'NGOÀI TẦM PHÁT HIỆN', colorClass: 'text-slate-400' },
  OUT_OF_SECTOR: { text: 'NGOÀI GÓC QUÉT', colorClass: 'text-amber-400' },
  NLOS_WEAK: { text: 'CHE KHUẤT ĐỊA HÌNH (NLOS)', colorClass: 'text-amber-400' },
};

const RADAR_STATUS_LABEL: Record<string, { text: string; colorClass: string }> = {
  TRACKING: { text: 'ĐANG BÁM MỤC TIÊU', colorClass: 'text-rose-400' },
  NLOS_BLOCKED: { text: 'NLOS - BLOCKED', colorClass: 'text-amber-400' },
  CONE_OF_SILENCE: { text: 'VÙNG MÙ ĐỈNH ĐẦU', colorClass: 'text-amber-400' },
  OUT_OF_RANGE: { text: 'NGOÀI TẦM RADAR', colorClass: 'text-slate-400' },
  OUT_OF_SECTOR: { text: 'NGOÀI GÓC MỞ RADAR', colorClass: 'text-slate-400' },
};

const EOIR_STATUS_LABEL: Record<string, { text: string; colorClass: string }> = {
  IDENTIFIED: { text: 'NHẬN DIỆN RÕ UAV (ID)', colorClass: 'text-emerald-400' },
  RECOGNIZED: { text: 'PHÂN BIỆT MỤC TIÊU', colorClass: 'text-sky-300' },
  DETECTED: { text: 'PHÁT HIỆN ĐIỂM ẢNH', colorClass: 'text-amber-300' },
  NLOS_BLOCKED: { text: 'NLOS – CHE KHUẤT', colorClass: 'text-amber-400' },
  OUT_OF_FOV: { text: 'NGOÀI GÓC NHÌN FOV', colorClass: 'text-slate-400' },
  POOR_VISIBILITY: { text: 'TẦM NHÌN KÉM (MÙ/ĐÊM)', colorClass: 'text-rose-400' },
};

const FAILSAFE_LABEL: Record<string, { text: string; colorClass: string }> = {
  NORMAL: { text: 'BAY BÌNH THƯỜNG', colorClass: 'text-emerald-400' },
  RTH: { text: 'RTH (QUAY VỀ PILOT)', colorClass: 'text-amber-400' },
  FORCED_LANDING: { text: 'FORCED LANDING (HẠ CÁNH)', colorClass: 'text-rose-400' },
  ATTI: { text: 'ATTI (MẤT GPS - TRÔI DẠT)', colorClass: 'text-purple-400' },
  SPOOFED_REDIRECT: { text: 'SPOOF → VÙNG AN TOÀN', colorClass: 'text-purple-300' },
  SPOOFED_PUSHBACK: { text: 'SPOOF → ĐẨY KHỎI VÙNG CẤM', colorClass: 'text-purple-300' },
  TAKEOVER_CONTROL: { text: 'ĐÃ CHIẾM QUYỀN ĐIỀU KHIỂN', colorClass: 'text-cyan-300' },
};

const FUSION_PHASE_LABEL: Record<string, { text: string; colorClass: string }> = {
  SEARCHING: { text: 'ĐANG TRINH SÁT ĐA KÊNH', colorClass: 'text-slate-400' },
  CUE_ACQUIRED: { text: 'ĐÃ NHẬN CHỈ THỊ CUE', colorClass: 'text-amber-300' },
  SLEWING: { text: 'SLEW-TO-CUE ĐANG XOAY', colorClass: 'text-amber-300' },
  OPTICAL_LOCK: { text: 'KHÓA QUANG HỌC EO/IR', colorClass: 'text-sky-300' },
  FUSED_CONFIRMED: { text: 'XÁC MINH HỢP NHẤT', colorClass: 'text-emerald-300' },
};

export const SpectrumHUD: React.FC<SpectrumHUDProps> = ({
  subsystem,
  rfSensor,
  aesaRadar,
  eoIr,
  rfJammer,
  sensorFusion,
  swarm,
  telemetry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(false);
  const stateRef = useRef({
    subsystem,
    rfSensor,
    aesaRadar,
    eoIr,
    rfJammer,
    sensorFusion,
    swarm,
    telemetry,
  });

  useEffect(() => {
    collapsedRef.current = collapsed;
  }, [collapsed]);

  useEffect(() => {
    stateRef.current = {
      subsystem,
      rfSensor,
      aesaRadar,
      eoIr,
      rfJammer,
      sensorFusion,
      swarm,
      telemetry,
    };
  }, [subsystem, rfSensor, aesaRadar, eoIr, rfJammer, sensorFusion, swarm, telemetry]);

  useEffect(() => {
    let rafId = 0;
    const startTime = performance.now();

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas && !collapsedRef.current) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(260, Math.floor(rect.width));
        const h = Math.max(130, Math.floor(rect.height));

        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const t = (now - startTime) / 1000;
          const s = stateRef.current;

          if (s.subsystem === 'rf-sensor') {
            renderRFSpectrum(ctx, w, h, t, s.rfSensor, s.telemetry);
          } else if (s.subsystem === 'aesa-radar') {
            renderAESARadarScope(ctx, w, h, t, s.aesaRadar, s.telemetry);
          } else if (s.subsystem === 'eo-ir') {
            renderEOIRCameraFeed(ctx, w, h, t, s.eoIr, s.telemetry);
          } else if (s.subsystem === 'sensor-fusion') {
            renderSensorFusionScope(ctx, w, h, t, s.sensorFusion, s.aesaRadar, s.telemetry);
          } else if (s.rfJammer.countermeasureMode === 'gnss_spoofing') {
            renderGNSSSpoofingMonitor(ctx, w, h, t, s.rfJammer, s.telemetry);
          } else if (s.rfJammer.countermeasureMode === 'takeover') {
            renderTakeoverMonitor(ctx, w, h, t, s.rfJammer, s.telemetry);
          } else {
            renderJammerSpectrum(
              ctx,
              w,
              h,
              t,
              s.rfJammer,
              s.rfSensor.uavFlightMode === 'autonomous_silent',
              s.telemetry
            );
          }
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const title =
    subsystem === 'rf-sensor'
      ? 'Máy phân tích phổ RF (Spectrum Analyzer)'
      : subsystem === 'aesa-radar'
        ? 'Radar PPI & Phổ Micro-Doppler'
        : subsystem === 'eo-ir'
          ? eoIr.sensorMode === 'eo'
            ? 'Kính ngắm Quang học (EO Daylight)'
            : 'Kính ngắm Hồng ngoại Nhiệt (LWIR)'
          : subsystem === 'sensor-fusion'
            ? 'Hợp nhất Cảm biến & Slew-to-Cue'
            : rfJammer.countermeasureMode === 'gnss_spoofing'
              ? 'Giả mạo GNSS L1 (Correlation Capture)'
              : rfJammer.countermeasureMode === 'takeover'
                ? 'Chiếm quyền Giao thức (Cyber Takeover)'
                : 'Phổ Chế áp RF (1.5 – 6.0 GHz)';

  const rfStatus = RF_STATUS_LABEL[telemetry?.rfSensor.status ?? 'OUT_OF_RANGE'];
  const radarStatus = RADAR_STATUS_LABEL[telemetry?.aesaRadar.status ?? 'OUT_OF_RANGE'];
  const eoirStatus = EOIR_STATUS_LABEL[telemetry?.eoIr.status ?? 'OUT_OF_FOV'];
  const fusionStatus = FUSION_PHASE_LABEL[telemetry?.sensorFusion.phase ?? 'SEARCHING'];
  const jamStatus = FAILSAFE_LABEL[telemetry?.rfJammer.failSafeState ?? 'NORMAL'];

  return (
    <section
      aria-label="Màn hình phân tích thời gian thực"
      className="fixed top-16 left-3 z-20 w-[416px] max-w-[calc(100vw-360px)] rounded-lg border border-slate-700/85 bg-slate-900/85 backdrop-blur-md shadow-2xl overflow-hidden transition-all"
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 bg-slate-950/60 ${
          collapsed ? '' : 'border-b border-slate-700/80'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {subsystem === 'rf-sensor' && <Radio className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
          {subsystem === 'aesa-radar' && <Radar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          {subsystem === 'eo-ir' && <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          {subsystem === 'sensor-fusion' && <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          {subsystem === 'rf-jammer' && rfJammer.countermeasureMode === 'jamming' && (
            <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          {subsystem === 'rf-jammer' && rfJammer.countermeasureMode === 'gnss_spoofing' && (
            <Satellite className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          )}
          {subsystem === 'rf-jammer' && rfJammer.countermeasureMode === 'takeover' && (
            <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          )}
          <span className="text-xs font-semibold tracking-wide text-slate-100 truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono text-[10px] tabular-nums text-slate-400 whitespace-nowrap">
            {subsystem === 'rf-sensor' &&
              (swarm.enabled && telemetry
                ? `${rfSensor.scanBandMHz} MHz · RID ${telemetry.swarm.remoteIdDecodedCount}/${telemetry.swarm.totalCount}`
                : `${rfSensor.scanBandMHz} MHz`)}
            {subsystem === 'aesa-radar' &&
              (swarm.enabled && telemetry
                ? `${aesaRadar.band}-Band · BẦY ${telemetry.swarm.lockedCount}/${telemetry.swarm.radarMaxChannels} KÊNH`
                : `${aesaRadar.band}-Band · ${
                    aesaRadar.arrayConfig === 'rotating-360'
                      ? `QUAY ${aesaRadar.rotationRpm}RPM`
                      : aesaRadar.arrayConfig === 'tri-360'
                        ? '3×120°'
                        : aesaRadar.arrayConfig === 'quad-360'
                          ? '4×90°'
                          : `1×${aesaRadar.sectorSpanDeg}° · EL ${aesaRadar.maxElevationDeg}°`
                  }`)}
            {subsystem === 'eo-ir' &&
              `${eoIr.opticalZoom}x · FOV ${telemetry ? telemetry.eoIr.horizontalFovDeg.toFixed(1) : '12.0'}°`}
            {subsystem === 'sensor-fusion' &&
              `${telemetry?.sensorFusion.activeSensorCount ?? 0}/3 SENSORS · ${
                sensorFusion.slewToCueEnabled ? 'SLEW ON' : 'SLEW OFF'
              }`}
            {subsystem === 'rf-jammer' &&
              (swarm.enabled && telemetry
                ? rfJammer.txEnabled
                  ? `BẦY ${telemetry.swarm.suppressedCount}/${telemetry.swarm.totalCount} CHẾ ÁP`
                  : `BẦY ${swarm.count} UAV · STANDBY`
                : rfJammer.txEnabled
                  ? rfJammer.countermeasureMode === 'gnss_spoofing'
                    ? `L1 +${rfJammer.spoofPowerAdvantageDb} dB`
                    : rfJammer.countermeasureMode === 'takeover'
                      ? `${Math.round(telemetry?.rfJammer.takeoverProgressPct ?? 0)}%`
                      : `TX ${rfJammer.txPowerW}W`
                  : 'TX STANDBY')}
          </span>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Mở rộng màn hình phân tích' : 'Thu gọn màn hình phân tích'}
            className="p-0.5 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible Canvas & Telemetry Body */}
      <div className={collapsed ? 'hidden' : 'block'}>
        {/* Real-time 2D Canvas */}
        <div className="h-[156px] w-full bg-slate-950/90">
          <canvas ref={canvasRef} className="block h-full w-full" />
        </div>

        {/* Live Numeric Readouts Strip */}
        <div className="px-3 py-2 border-t border-slate-800 bg-slate-950/75 text-[11px]">
        {subsystem === 'rf-sensor' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
                <span>
                  Rx:{' '}
                  <strong className="text-cyan-300">
                    {telemetry ? `${telemetry.rfSensor.rxPowerDbm.toFixed(1)} dBm` : '--'}
                  </strong>
                </span>
                <span>
                  DF:{' '}
                  <strong className="text-slate-100">
                    {telemetry ? `${Math.round(telemetry.rfSensor.uavAzimuthDeg)}°` : '--'}
                  </strong>
                </span>
                <span>
                  Ngẩng:{' '}
                  <strong className="text-slate-100">
                    {telemetry ? `${telemetry.rfSensor.uavElevationDeg.toFixed(0)}°` : '--'}
                  </strong>
                </span>
              </div>
              <span className={`font-semibold text-[11px] whitespace-nowrap ${rfStatus.colorClass}`}>
                {telemetry?.swarm.enabled
                  ? telemetry.rfSensor.status === 'RF_SILENT'
                    ? rfStatus.text
                    : `BẦY ${telemetry.swarm.rfDetectedCount}/${telemetry.swarm.totalCount} RF`
                  : rfStatus.text}
              </span>
            </div>

            {rfSensor.remoteIdEnabled && telemetry && (
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/90 font-mono text-[10px] tabular-nums">
                {telemetry.swarm.enabled ? (
                  telemetry.rfSensor.status === 'RF_SILENT' ||
                  rfSensor.uavFlightMode === 'autonomous_silent' ? (
                    <>
                      <span className="text-slate-400 truncate">
                        Remote ID Bầy đàn ({telemetry.rfSensor.remoteId.protocolLabel})
                      </span>
                      <span className="font-semibold text-rose-400 whitespace-nowrap shrink-0">
                        MÙ RF – KHÔNG PHÁT REMOTE ID
                      </span>
                    </>
                  ) : telemetry.swarm.remoteIdDecodedCount > 0 ? (
                    <>
                      <span className="text-emerald-300 font-semibold truncate">
                        RID BẦY ĐÀN: ĐÃ GIẢI MÃ {telemetry.swarm.remoteIdDecodedCount}/{telemetry.swarm.totalCount} UAV
                      </span>
                      <span className="text-slate-300 whitespace-nowrap shrink-0">
                        {telemetry.rfSensor.remoteId.protocolLabel.split(' ')[0]} ·{' '}
                        <strong className="text-emerald-300">MULTI-LINK</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-slate-400 truncate">
                        Remote ID Bầy đàn ({telemetry.rfSensor.remoteId.protocolLabel})
                      </span>
                      <span className="font-semibold text-amber-400 whitespace-nowrap shrink-0">
                        {telemetry.rfSensor.remoteId.status === 'BAND_MISMATCH'
                          ? 'LỆCH BĂNG TẦN'
                          : 'CHỜ GÓI TIN RID'}
                      </span>
                    </>
                  )
                ) : telemetry.rfSensor.status === 'RF_SILENT' ||
                  rfSensor.uavFlightMode === 'autonomous_silent' ? (
                  <>
                    <span className="text-slate-400 truncate">
                      Remote ID ({telemetry.rfSensor.remoteId.protocolLabel})
                    </span>
                    <span className="font-semibold text-rose-400 whitespace-nowrap shrink-0">
                      MÙ RF – KHÔNG PHÁT REMOTE ID
                    </span>
                  </>
                ) : telemetry.rfSensor.remoteId.status === 'DECODED' ? (
                  <>
                    <span className="text-emerald-300 font-semibold truncate">
                      RID: {telemetry.rfSensor.remoteId.uasId}
                    </span>
                    <span className="text-slate-300 whitespace-nowrap shrink-0">
                      Pilot:{' '}
                      <strong className="text-emerald-300">
                        {Math.round(telemetry.rfSensor.remoteId.pilotDistanceM)}m ·{' '}
                        {Math.round(telemetry.rfSensor.remoteId.pilotAzimuthDeg)}°
                      </strong>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-slate-400 truncate">
                      Remote ID ({telemetry.rfSensor.remoteId.protocolLabel})
                    </span>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        telemetry.rfSensor.remoteId.status === 'BAND_MISMATCH'
                          ? 'text-amber-400'
                          : telemetry.rfSensor.remoteId.status === 'WEAK_SIGNAL'
                            ? 'text-amber-300'
                            : 'text-slate-500'
                      }`}
                    >
                      {telemetry.rfSensor.remoteId.status === 'BAND_MISMATCH'
                        ? 'LỆCH BĂNG TẦN'
                        : telemetry.rfSensor.remoteId.status === 'WEAK_SIGNAL'
                          ? 'SNR YẾU – CHƯA GIẢI MÃ'
                          : 'CHỜ GÓI TIN RID'}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {subsystem === 'aesa-radar' && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
              <span>
                R:{' '}
                <strong className="text-emerald-300">
                  {telemetry ? `${Math.round(telemetry.aesaRadar.uavDistanceM)} m` : '--'}
                </strong>
              </span>
              <span>
                SNR:{' '}
                <strong className="text-slate-100">
                  {telemetry ? `${telemetry.aesaRadar.snrDb.toFixed(1)} dB` : '--'}
                </strong>
              </span>
              <span>
                Mưa:{' '}
                <strong className="text-amber-300">
                  -{telemetry ? telemetry.aesaRadar.weatherLossDb.toFixed(1) : '0.0'} dB
                </strong>
              </span>
            </div>
            <span className={`font-semibold text-[11px] whitespace-nowrap flex items-center gap-1 ${radarStatus.colorClass}`}>
              {telemetry?.aesaRadar.status === 'NLOS_BLOCKED' && (
                <AlertTriangle className="w-3 h-3 shrink-0" />
              )}
              {radarStatus.text}
            </span>
          </div>
        )}

        {subsystem === 'eo-ir' && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 font-mono tabular-nums text-slate-300 truncate">
              <span>
                AI:{' '}
                <strong
                  className={
                    telemetry?.eoIr.status === 'IDENTIFIED'
                      ? 'text-emerald-300'
                      : telemetry?.eoIr.status === 'RECOGNIZED'
                        ? 'text-sky-300'
                        : 'text-amber-300'
                  }
                >
                  {eoIr.aiClassifierEnabled && telemetry && telemetry.eoIr.aiConfidencePct > 0
                    ? `${telemetry.eoIr.aiDetectedClass} ${Math.round(telemetry.eoIr.aiConfidencePct)}%`
                    : telemetry?.eoIr.status === 'NLOS_BLOCKED'
                      ? 'NLOS'
                      : '---'}
                </strong>
              </span>
              <span>
                LRF:{' '}
                <strong className="text-emerald-300">
                  {telemetry?.eoIr.lrfMeasuredM !== null && telemetry?.eoIr.lrfMeasuredM !== undefined
                    ? `${Math.round(telemetry.eoIr.lrfMeasuredM)} m`
                    : '---'}
                </strong>
              </span>
            </div>
            <span className={`font-semibold text-[11px] whitespace-nowrap shrink-0 ${eoirStatus.colorClass}`}>
              {eoirStatus.text}
            </span>
          </div>
        )}

        {subsystem === 'sensor-fusion' && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 font-mono tabular-nums text-slate-300">
              <span>
                Tin cậy:{' '}
                <strong className="text-emerald-300">
                  {telemetry ? `${telemetry.sensorFusion.fusedConfidencePct.toFixed(0)}%` : '--'}
                </strong>
              </span>
              <span>
                CEP:{' '}
                <strong className="text-sky-300">
                  {telemetry ? `±${telemetry.sensorFusion.cepErrorM.toFixed(1)}m` : '--'}
                </strong>
              </span>
              <span>
                Δθ:{' '}
                <strong className="text-amber-300">
                  {telemetry ? `${telemetry.sensorFusion.slewErrorDeg.toFixed(1)}°` : '--'}
                </strong>
              </span>
            </div>
            <span className={`font-semibold text-[11px] whitespace-nowrap shrink-0 ${fusionStatus.colorClass}`}>
              {fusionStatus.text}
            </span>
          </div>
        )}

        {subsystem === 'rf-jammer' && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
              {rfJammer.countermeasureMode === 'jamming' && (
                <>
                  {(rfJammer.bandRC24 || rfJammer.bandRC58 || !rfJammer.bandGNSS) && (
                    <span>
                      RC J/S:{' '}
                      <strong
                        className={
                          telemetry && telemetry.rfJammer.rcEffective
                            ? 'text-amber-300'
                            : 'text-slate-300'
                        }
                      >
                        {telemetry && rfJammer.txEnabled
                          ? telemetry.rfSensor.autonomousSilent
                            ? 'NO RC'
                            : `${telemetry.rfJammer.jsRatioDb >= 0 ? '+' : ''}${telemetry.rfJammer.jsRatioDb.toFixed(1)} dB`
                          : 'OFF'}
                      </strong>
                    </span>
                  )}
                  {rfJammer.bandGNSS && (
                    <span>
                      GNSS J/S:{' '}
                      <strong
                        className={
                          telemetry && telemetry.rfJammer.gnssEffective
                            ? 'text-purple-300'
                            : 'text-slate-300'
                        }
                      >
                        {telemetry && rfJammer.txEnabled
                          ? `${telemetry.rfJammer.gnssJsRatioDb >= 0 ? '+' : ''}${telemetry.rfJammer.gnssJsRatioDb.toFixed(1)} dB`
                          : 'OFF'}
                      </strong>
                    </span>
                  )}
                </>
              )}
              {rfJammer.countermeasureMode === 'gnss_spoofing' && (
                <span>
                  L1 Margin:{' '}
                  <strong
                    className={
                      telemetry?.rfJammer.spoofLocked ? 'text-purple-300' : 'text-slate-300'
                    }
                  >
                    {telemetry && rfJammer.txEnabled
                      ? `${telemetry.rfJammer.spoofMarginDb >= 0 ? '+' : ''}${telemetry.rfJammer.spoofMarginDb.toFixed(1)} dB`
                      : 'OFF'}
                  </strong>
                </span>
              )}
              {rfJammer.countermeasureMode === 'takeover' && (
                <span>
                  ID:{' '}
                  <strong className="text-cyan-300">
                    {telemetry?.rfJammer.capturedTargetId ?? '---'}
                  </strong>
                </span>
              )}
              {rfJammer.antennaType === 'directional' && (
                <span>
                  Chùm{' '}
                  <strong className="text-slate-200">{rfJammer.beamwidthDeg}°</strong>
                  {' · '}EL{' '}
                  <strong className="text-slate-200">
                    {Math.round(telemetry?.rfJammer.aimElevationDeg ?? rfJammer.manualElevationDeg)}°
                  </strong>
                </span>
              )}
              <span
                className={
                  telemetry?.rfJammer.isNLOS ? 'text-amber-400 font-semibold' : 'text-emerald-400'
                }
              >
                {telemetry?.rfJammer.isNLOS ? 'NLOS (-18 dB)' : 'LOS'}
              </span>
            </div>
            <span className={`font-semibold text-[11px] whitespace-nowrap flex items-center gap-1 ${jamStatus.colorClass}`}>
              {telemetry?.rfJammer.failSafeState !== 'NORMAL' ? (
                <ShieldAlert className="w-3 h-3 shrink-0" />
              ) : (
                <Activity className="w-3 h-3 shrink-0" />
              )}
              {telemetry?.rfJammer.failSafeState === 'SPOOFED_PUSHBACK'
                ? `SPOOF ĐẨY → ${CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection].shortLabel.toUpperCase()} (${CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection].azimuthDeg
                    .toString()
                    .padStart(3, '0')}°)`
                : jamStatus.text}
            </span>
          </div>
        )}
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * CANVAS 2D RENDERER 1: RF SPECTRUM ANALYZER
 * ============================================================================ */

function renderRFSpectrum(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: RFSensorParams,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#050a14';
  ctx.fillRect(0, 0, w, h);

  const padL = 38;
  const padR = 10;
  const padT = 14;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minDb = -120;
  const maxDb = -40;
  const dbToY = (db: number) =>
    padT + plotH * (1 - Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb))));

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
  ctx.lineWidth = 1;
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';

  for (const db of [-110, -90, -70, -50]) {
    const y = dbToY(db);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(`${db}`, 4, y + 3);
  }

  const centerMHz = Number(params.scanBandMHz);
  const spanMHz = params.scanBandMHz === '900' ? 40 : 100;
  for (let i = 0; i <= 4; i++) {
    const x = padL + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    const fLabel = Math.round(centerMHz - spanMHz / 2 + (spanMHz * i) / 4);
    ctx.fillText(`${fLabel}`, x - 11, h - 6);
  }

  const threshY = dbToY(params.sensitivityDbm);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(padL, threshY);
  ctx.lineTo(w - padR, threshY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#fb7185';
  ctx.fillText(`Ngưỡng ${params.sensitivityDbm} dBm`, padL + 4, Math.max(padT + 10, threshY - 4));

  const isAutonomousSilent =
    params.uavFlightMode === 'autonomous_silent' || Boolean(telem?.rfSensor.autonomousSilent);
  const rxPower = telem ? telem.rfSensor.rxPowerDbm : -95;
  const swarmActive = Boolean(telem?.swarm.enabled);
  const swarmDecodedCount = telem?.swarm.remoteIdDecodedCount ?? 0;
  const swarmRfCount = telem?.swarm.rfDetectedCount ?? 0;
  const detected = !isAutonomousSilent && (swarmActive ? swarmRfCount > 0 : telem?.rfSensor.status === 'DETECTED');
  const rid = telem?.rfSensor.remoteId;
  const ridDecoded = !isAutonomousSilent && (swarmActive ? swarmDecodedCount > 0 : rid?.status === 'DECODED');
  const ridBandOk =
    !isAutonomousSilent && rid && rid.status !== 'BAND_MISMATCH' && rid.status !== 'DISABLED';
  const noiseFloorDb = isAutonomousSilent ? -114.5 : -112;

  const videoCenterNorm = 0.56;
  const rcHopNorm = 0.22 + (0.58 * ((Math.floor(t * 5) * 37) % 100)) / 100;
  const ridCenterNorm =
    params.remoteIdProtocol === 'ble5_lr'
      ? 0.24
      : params.remoteIdProtocol === 'wifi_nan'
        ? 0.36
        : 0.44;
  const ridBurstPulse = 0.72 + 0.28 * Math.abs(Math.sin(t * (rid?.packetRateHz || 2) * Math.PI));

  ctx.beginPath();
  const bins = 120;
  for (let i = 0; i <= bins; i++) {
    const u = i / bins;
    const x = padL + u * plotW;

    const jitter = Math.sin(i * 1.9 + t * 18) * 1.6 + Math.cos(i * 4.3 - t * 27) * 1.2;
    let db = noiseFloorDb + jitter;

    if (!isAutonomousSilent) {
      const dVideo = Math.abs(u - videoCenterNorm);
      if (dVideo < 0.14) {
        const shape = Math.exp(-Math.pow(dVideo / 0.062, 4));
        const videoDb = noiseFloorDb + Math.max(0, rxPower - noiseFloorDb) * shape;
        db = Math.max(db, videoDb + Math.sin(i * 3.1 + t * 20) * 1.1);
      }

      const dRc = Math.abs(u - rcHopNorm);
      if (dRc < 0.045) {
        const rcShape = Math.exp(-Math.pow(dRc / 0.015, 2));
        const rcDb = noiseFloorDb + Math.max(0, rxPower + 2 - noiseFloorDb) * rcShape;
        db = Math.max(db, rcDb);
      }

      // Remote ID broadcast beacon spike(s) (narrowband packet burst for single UAV or swarm)
      if (params.remoteIdEnabled && ridBandOk) {
        if (swarmActive && telem && telem.swarm.targets.length > 0) {
          for (let k = 0; k < telem.swarm.targets.length; k++) {
            const tgt = telem.swarm.targets[k];
            if (tgt.rfStatus !== 'DETECTED') continue;
            const uPos = ridCenterNorm + ((k - (telem.swarm.targets.length - 1) / 2) * 0.022);
            const dRid = Math.abs(u - uPos);
            if (dRid < 0.028) {
              const ridShape = Math.exp(-Math.pow(dRid / 0.009, 2));
              const pulse = 0.68 + 0.32 * Math.abs(Math.sin(t * (2.2 + k * 0.35) * Math.PI + k));
              const ridPeak = tgt.rfRxPowerDbm - 1.5;
              const ridDb = noiseFloorDb + Math.max(0, ridPeak - noiseFloorDb) * ridShape * pulse;
              db = Math.max(db, ridDb);
            }
          }
        } else {
          const dRid = Math.abs(u - ridCenterNorm);
          if (dRid < 0.036) {
            const ridShape = Math.exp(-Math.pow(dRid / 0.012, 2));
            const ridPeak = rxPower - 1.5;
            const ridDb = noiseFloorDb + Math.max(0, ridPeak - noiseFloorDb) * ridShape * ridBurstPulse;
            db = Math.max(db, ridDb);
          }
        }
      }
    }

    const y = dbToY(db);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  ctx.strokeStyle = detected ? '#22d3ee' : isAutonomousSilent ? '#f43f5e' : '#64748b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.lineTo(padL + plotW, padT + plotH);
  ctx.lineTo(padL, padT + plotH);
  ctx.closePath();
  ctx.fillStyle = detected
    ? 'rgba(6, 182, 212, 0.18)'
    : isAutonomousSilent
      ? 'rgba(244, 63, 94, 0.08)'
      : 'rgba(100, 116, 139, 0.12)';
  ctx.fill();

  if (isAutonomousSilent) {
    const boxW = Math.min(258, plotW - 14);
    const boxH = 38;
    const boxX = padL + (plotW - boxW) * 0.5;
    const boxY = padT + 18;
    ctx.fillStyle = 'rgba(30, 6, 14, 0.88)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fda4af';
    ctx.fillText('KHÔNG CÓ PHÁT XẠ RF (0 mW · IM LẶNG VÔ TUYẾN)', boxX + 8, boxY + 14);
    ctx.font = '8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('UAV bay tự hành INS/GNSS — RF & Remote ID bị mù', boxX + 8, boxY + 29);
    return;
  }

  // Highlight Remote ID Beacon Spike in Emerald when decoded
  if (params.remoteIdEnabled && ridDecoded) {
    const rxX = padL + ridCenterNorm * plotW;
    const rxY = dbToY(rxPower - 1.5);
    ctx.save();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(rxX, rxY);
    ctx.lineTo(rxX, padT + plotH);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#34d399';
    ctx.fillText('Remote ID', rxX - 22, Math.max(padT + 10, rxY - 5));
  }

  if (detected) {
    const vx = padL + videoCenterNorm * plotW;
    const vy = dbToY(rxPower);
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('OFDM Video', vx - 24, Math.max(padT + 10, vy - 5));
  }

  // Compact Decoded Remote ID Packet Telemetry Overlay (top-right inside spectrum plot)
  if (params.remoteIdEnabled && rid) {
    if (swarmActive && telem && ridDecoded) {
      const firstDecoded = telem.swarm.targets.find((tgt) => tgt.remoteIdStatus === 'DECODED');
      const boxW = 178;
      const boxH = 44;
      const boxX = w - padR - boxW - 3;
      const boxY = padT + 2;
      ctx.fillStyle = 'rgba(2, 16, 20, 0.88)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#34d399';
      ctx.fillText(
        `RID BẦY ĐÀN: ${swarmDecodedCount}/${telem.swarm.totalCount} UAV`,
        boxX + 5,
        boxY + 11
      );

      ctx.font = '8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(
        `RF DF: ${swarmRfCount}/${telem.swarm.totalCount} · MULTI-PILOT`,
        boxX + 5,
        boxY + 24
      );
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText(
        firstDecoded ? `${firstDecoded.id}: ${firstDecoded.remoteIdUasId}` : 'REMOTE ID OK',
        boxX + 5,
        boxY + 36
      );
    } else if (ridDecoded) {
      const boxW = 166;
      const boxH = 44;
      const boxX = w - padR - boxW - 3;
      const boxY = padT + 2;
      ctx.fillStyle = 'rgba(2, 16, 20, 0.86)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#34d399';
      ctx.fillText(`RID LOCK · CRC ${rid.crcValidPct.toFixed(1)}%`, boxX + 5, boxY + 11);

      ctx.font = '8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(`UAV: ${rid.uavLat.toFixed(4)}N, ${rid.uavLng.toFixed(4)}E`, boxX + 5, boxY + 24);
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText(`PLT: ${rid.pilotLat.toFixed(4)}N, ${rid.pilotLng.toFixed(4)}E`, boxX + 5, boxY + 36);
    } else if (rid.status === 'BAND_MISMATCH' || rid.status === 'WEAK_SIGNAL') {
      const tag = rid.status === 'BAND_MISMATCH' ? 'RID: CẦN 2.4/5.8 GHz' : 'RID: SNR YẾU';
      const boxW = 122;
      const boxH = 16;
      const boxX = w - padR - boxW - 3;
      const boxY = padT + 2;
      ctx.fillStyle = 'rgba(28, 16, 4, 0.85)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);
      ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(tag, boxX + 5, boxY + 11);
    }
  }
}

/* ============================================================================
 * CANVAS 2D RENDERER 2: AESA RADAR PPI + MICRO-DOPPLER SPECTRUM
 * ============================================================================ */

function renderAESARadarScope(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: AESARadarParams,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#050a14';
  ctx.fillRect(0, 0, w, h);

  const splitX = Math.floor(w * 0.44);
  const cx = splitX * 0.5;
  const cy = h * 0.52;
  const radius = Math.min(cx - 12, cy - 14);

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#04120f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.lineWidth = 1;
  for (const frac of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  const sweepAz = telem ? telem.aesaRadar.scanAzimuthDeg : (t * 140) % 360;
  const singleHalfSpan = Math.max(15, Math.min(75, params.sectorSpanDeg / 2));
  const activeSweepAz =
    params.arrayConfig === 'single-120'
      ? params.arrayAzimuthDeg + Math.sin(t * 2.8) * singleHalfSpan
      : sweepAz;
  const sweepRad = ((activeSweepAz - 90) * Math.PI) / 180;

  if (params.arrayConfig === 'single-120') {
    const startRad = ((params.arrayAzimuthDeg - singleHalfSpan - 90) * Math.PI) / 180;
    const endRad = ((params.arrayAzimuthDeg + singleHalfSpan - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startRad, endRad);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Inner amber arc showing zenith Cone-of-Silence boundary derived from maxElevationDeg
    const coneFrac = Math.max(0.08, Math.min(0.85, Math.cos((params.maxElevationDeg * Math.PI) / 180)));
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * coneFrac, startRad, endRad);
    ctx.stroke();
    ctx.restore();
  } else if (params.arrayConfig === 'rotating-360') {
    const startRad = ((sweepAz - 60 - 90) * Math.PI) / 180;
    const endRad = ((sweepAz + 60 - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startRad, endRad);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fill();
  } else if (params.arrayConfig === 'tri-360' || params.arrayConfig === 'quad-360') {
    const faces = params.arrayConfig === 'tri-360' ? 3 : 4;
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    for (let i = 0; i < faces; i++) {
      const divAz = (360 / faces) * i + 180 / faces;
      const divRad = ((divAz - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(divRad) * radius, cy + Math.sin(divRad) * radius);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  const trailSpan = params.arrayConfig === 'single-120' ? 0.16 : 0.35;
  ctx.arc(cx, cy, radius, sweepRad - trailSpan, sweepRad);
  ctx.closePath();
  ctx.fillStyle = 'rgba(52, 211, 153, 0.24)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepRad) * radius, cy + Math.sin(sweepRad) * radius);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const maxR = telem?.aesaRadar.maxRangeM ?? 1100;

  if (params.enableBirds && telem) {
    for (const bird of telem.aesaRadar.birds) {
      const rNorm = Math.min(0.95, bird.distanceM / maxR);
      const bRad = ((bird.azimuthDeg - 90) * Math.PI) / 180;
      const bx = cx + Math.cos(bRad) * radius * rNorm;
      const by = cy + Math.sin(bRad) * radius * rNorm;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (telem && telem.swarm.enabled && telem.swarm.targets.length > 0) {
    ctx.font = '8px "JetBrains Mono", monospace';
    for (const tgt of telem.swarm.targets) {
      const rNorm = Math.min(0.96, tgt.distanceM / maxR);
      const tRad = ((tgt.azimuthDeg - 90) * Math.PI) / 180;
      const tx = cx + Math.cos(tRad) * radius * rNorm;
      const ty = cy + Math.sin(tRad) * radius * rNorm;

      if (tgt.radarChannelState === 'LOCKED') {
        ctx.strokeStyle = '#ef4444';
        ctx.fillStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(tx, ty, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeRect(tx - 5, ty - 5, 10, 10);
        if (tgt.radarChannelSlot !== null) {
          ctx.fillStyle = '#fecaca';
          ctx.fillText(`C${tgt.radarChannelSlot}`, tx + 6, ty - 2);
        }
      } else if (tgt.radarChannelState === 'SATURATED_QUEUE') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tx, ty - 4.5);
        ctx.lineTo(tx + 4, ty + 3.5);
        ctx.lineTo(tx - 4, ty + 3.5);
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (telem) {
    const uavNorm = Math.min(0.96, telem.aesaRadar.uavDistanceM / maxR);
    const uRad = ((telem.aesaRadar.uavAzimuthDeg - 90) * Math.PI) / 180;
    const ux = cx + Math.cos(uRad) * radius * uavNorm;
    const uy = cy + Math.sin(uRad) * radius * uavNorm;

    const isTracked = telem.aesaRadar.status === 'TRACKING';
    const isBlocked = telem.aesaRadar.status === 'NLOS_BLOCKED';

    ctx.strokeStyle = isTracked ? '#ef4444' : isBlocked ? '#f59e0b' : '#64748b';
    ctx.fillStyle = isTracked ? '#ef4444' : isBlocked ? '#f59e0b' : '#64748b';
    ctx.lineWidth = 1.3;

    if (isTracked) {
      ctx.beginPath();
      ctx.arc(ux, uy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeRect(ux - 5.5, uy - 5.5, 11, 11);
    } else {
      ctx.beginPath();
      ctx.arc(ux, uy, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#34d399';
  ctx.fillText('PPI', 8, 12);

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.75)';
  ctx.beginPath();
  ctx.moveTo(splitX, 6);
  ctx.lineTo(splitX, h - 6);
  ctx.stroke();

  const rx0 = splitX + 10;
  const rw = w - rx0 - 10;
  const ry0 = 20;
  const rh = h - 40;

  ctx.fillStyle = '#94a3b8';
  ctx.fillText('Micro-Doppler (HERM)', rx0, 12);

  if (telem?.swarm.enabled) {
    const saturated = telem.swarm.queuedOverflowCount > 0;
    const badgeText = saturated
      ? `KÊNH ${telem.swarm.lockedCount}/${telem.swarm.radarMaxChannels} · CHỜ +${telem.swarm.queuedOverflowCount}`
      : `KÊNH ${telem.swarm.lockedCount}/${telem.swarm.radarMaxChannels}`;
    ctx.fillStyle = saturated ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.16)';
    const bw = Math.min(rw, ctx.measureText(badgeText).width + 10);
    ctx.fillRect(w - bw - 8, 3, bw, 13);
    ctx.fillStyle = saturated ? '#fbbf24' : '#34d399';
    ctx.fillText(badgeText, w - bw - 3, 12);
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
  ctx.beginPath();
  ctx.moveTo(rx0, ry0 + rh);
  ctx.lineTo(rx0 + rw, ry0 + rh);
  ctx.moveTo(rx0 + rw / 2, ry0);
  ctx.lineTo(rx0 + rw / 2, ry0 + rh);
  ctx.stroke();

  const isTracked = telem?.swarm.enabled
    ? telem.swarm.lockedCount > 0
    : telem?.aesaRadar.status === 'TRACKING';
  const sharpness = params.band === 'Ku' ? 0.011 : params.band === 'X' ? 0.017 : 0.026;

  ctx.beginPath();
  const samples = 110;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const freqNorm = (u - 0.5) * 2;
    let amp = 0.05 + 0.04 * Math.abs(Math.sin(i * 2.1 + t * 14));

    if (isTracked) {
      amp += 0.85 * Math.exp(-Math.pow((freqNorm - 0.05) / (sharpness * 1.4), 2));
      for (const k of [-3, -2, -1, 1, 2, 3]) {
        const harmonicPos = 0.05 + k * 0.25 + Math.sin(t * 7) * 0.012;
        const hHeight = (0.58 - Math.abs(k) * 0.11) * (0.85 + 0.15 * Math.sin(t * 22 + k));
        amp += hHeight * Math.exp(-Math.pow((freqNorm - harmonicPos) / sharpness, 2));
      }
    }

    const x = rx0 + u * rw;
    const y = ry0 + rh - Math.min(1, amp) * rh;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isTracked ? '#ef4444' : '#475569';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (params.enableBirds) {
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const freqNorm = (u - 0.5) * 2;
      const wingShift = Math.sin(t * 9) * 0.07;
      const birdAmp =
        0.48 * Math.exp(-Math.pow((freqNorm + 0.08 - wingShift) / 0.075, 2)) +
        0.25 * Math.exp(-Math.pow((freqNorm + 0.08 + wingShift * 1.6) / 0.05, 2));
      const x = rx0 + u * rw;
      const y = ry0 + rh - Math.min(0.95, birdAmp) * rh;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  ctx.fillStyle = '#f87171';
  ctx.fillText('— UAV (HERM)', rx0, h - 6);
  if (params.enableBirds) {
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('— Chim', rx0 + 84, h - 6);
  }
}

/* ============================================================================
 * CANVAS 2D RENDERER 3: EO/IR OPTICAL & THERMAL GIMBAL CAMERA FEED
 * ============================================================================ */

function renderEOIRCameraFeed(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: EOIRCameraParams,
  telem: SimulationTelemetry | null
) {
  const mode = params.sensorMode;
  const isIR = mode !== 'eo';

  // 1. Sensor Sky / Background Tone
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (mode === 'eo') {
    if (params.atmosphere === 'night') {
      bgGrad.addColorStop(0, '#02040a');
      bgGrad.addColorStop(1, '#090e1a');
    } else if (params.atmosphere === 'fog') {
      bgGrad.addColorStop(0, '#334155');
      bgGrad.addColorStop(1, '#475569');
    } else {
      bgGrad.addColorStop(0, '#0c2747');
      bgGrad.addColorStop(1, '#1e3a5f');
    }
  } else if (mode === 'ir_white_hot') {
    bgGrad.addColorStop(0, '#0c0f14');
    bgGrad.addColorStop(1, '#1b2029');
  } else {
    // Ironbow thermal palette backdrop
    bgGrad.addColorStop(0, '#120526');
    bgGrad.addColorStop(1, '#260b45');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const eo = telem?.eoIr;
  const cx = w / 2;
  const cy = h / 2;

  // Subtle horizon line shifting with gimbal pitch
  const pitchOffset = (eo?.gimbalElevationDeg ?? 14) * 1.4;
  const horizonY = cy + 28 + pitchOffset;
  if (horizonY < h + 10) {
    ctx.fillStyle =
      mode === 'ir_ironbow'
        ? 'rgba(76, 29, 149, 0.35)'
        : mode === 'ir_white_hot'
          ? 'rgba(51, 65, 85, 0.3)'
          : 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(0, Math.max(0, horizonY), w, h - Math.max(0, horizonY));
  }

  // 2. Render Airframe-Specific UAV Silhouette Inside Camera Reticle if Visible (LOS + In FOV)
  if (eo && eo.isInFov && !eo.isNLOS) {
    const ux = cx + eo.uavOffsetFovX * (w * 0.42);
    const uy = cy - eo.uavOffsetFovY * (h * 0.42);
    const uavScale = Math.max(0.32, Math.min(2.35, eo.pixelsOnTarget / 15));
    const visAlpha = Math.max(0.12, Math.min(1, eo.contrastScore / 85));
    const uavType = params.targetUavType;

    ctx.save();
    ctx.translate(ux, uy);
    ctx.scale(uavScale, uavScale);
    ctx.globalAlpha = visAlpha;

    const strokeMain =
      mode === 'ir_white_hot'
        ? '#e2e8f0'
        : mode === 'ir_ironbow'
          ? '#fb923c'
          : params.atmosphere === 'night'
            ? '#334155'
            : '#0f172a';
    const fillCore =
      mode === 'ir_white_hot'
        ? '#ffffff'
        : mode === 'ir_ironbow'
          ? '#fef9c3'
          : params.atmosphere === 'night'
            ? '#475569'
            : '#e2e8f0';

    // Thermal halo for IR channels
    if (isIR) {
      const haloR = uavType === 'fixed_wing' ? 23 : uavType === 'dji_mini' ? 12 : 19;
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, haloR);
      if (mode === 'ir_white_hot') {
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        glow.addColorStop(0.5, 'rgba(203, 213, 225, 0.4)');
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
        glow.addColorStop(0.45, 'rgba(249, 115, 22, 0.62)');
        glow.addColorStop(0.8, 'rgba(192, 38, 211, 0.24)');
        glow.addColorStop(1, 'rgba(192, 38, 211, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    const spinW = 4.5 + Math.sin(t * 45) * 1.4;

    if (uavType === 'fixed_wing') {
      // Swept Fixed-Wing UAV profile + V-tail + hot rear pusher engine
      ctx.strokeStyle = strokeMain;
      ctx.fillStyle = fillCore;
      ctx.lineWidth = 2.2;
      // Wide swept wings
      ctx.beginPath();
      ctx.moveTo(-22, 2);
      ctx.lineTo(-4, -3);
      ctx.lineTo(4, -3);
      ctx.lineTo(22, 2);
      ctx.lineTo(18, 4.5);
      ctx.lineTo(3, 1.5);
      ctx.lineTo(-3, 1.5);
      ctx.lineTo(-18, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Fuselage pod + V-tail
      ctx.fillRect(-2.6, -6, 5.2, 11);
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.lineTo(0, -4);
      ctx.lineTo(6, -8);
      ctx.stroke();

      // Glowing rear engine heat spot
      if (isIR) {
        ctx.fillStyle = mode === 'ir_ironbow' ? '#ffffff' : '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -3.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (uavType === 'dji_matrice') {
      // Enterprise DJI Matrice RTK: wide H-arms, dual RTK antennas, tall landing skids, payload pod
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-17, -4);
      ctx.lineTo(17, -4);
      // Tall landing skids
      ctx.moveTo(-7, 2);
      ctx.lineTo(-9, 10);
      ctx.moveTo(7, 2);
      ctx.lineTo(9, 10);
      ctx.moveTo(-11, 10);
      ctx.lineTo(-6, 10);
      ctx.moveTo(6, 10);
      ctx.lineTo(11, 10);
      ctx.stroke();

      ctx.fillStyle = fillCore;
      ctx.fillRect(-7, -5, 14, 7);
      // Underbelly Zenmuse camera pod
      ctx.fillRect(-2.5, 2, 5, 4.5);
      // Dual RTK stalks
      ctx.fillRect(-4.5, -8, 1.8, 3);
      ctx.fillRect(2.7, -8, 1.8, 3);
      // 4 Enterprise motors
      for (const mx of [-17, -10, 10, 17]) {
        ctx.beginPath();
        ctx.arc(mx, -5.5, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (uavType === 'hexacopter') {
      // Heavy 6-Rotor Hexacopter silhouette
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -3);
      ctx.lineTo(18, -3);
      ctx.moveTo(-12, -6);
      ctx.lineTo(12, -6);
      ctx.stroke();

      ctx.fillStyle = fillCore;
      ctx.fillRect(-6, -5, 12, 6);
      ctx.fillRect(-3, 1, 6, 4.5); // Suspended payload canister
      for (const mx of [-18, -11, -5, 5, 11, 18]) {
        ctx.beginPath();
        ctx.arc(mx, -5, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (uavType === 'dji_mini') {
      // Compact DJI Mini Series micro quadcopter
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9.5, -2.5);
      ctx.lineTo(9.5, -2.5);
      ctx.stroke();
      ctx.fillStyle = fillCore;
      ctx.fillRect(-3.6, -3.5, 7.2, 4.2);
      for (const mx of [-9.5, -5, 5, 9.5]) {
        ctx.beginPath();
        ctx.arc(mx, -3.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Tactical Quadcopter FPV
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-14, -4);
      ctx.lineTo(14, -4);
      ctx.stroke();
      ctx.fillStyle = fillCore;
      ctx.fillRect(-5.5, -4.5, 11, 5.5);
      for (const mx of [-14, -7, 7, 14]) {
        ctx.beginPath();
        ctx.arc(mx, -5, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Rotor blur streaks in EO daylight mode for multi-rotors
    if (!isIR && uavType !== 'fixed_wing') {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.1;
      const span = uavType === 'dji_mini' ? 9.5 : uavType === 'dji_matrice' || uavType === 'hexacopter' ? 17 : 14;
      for (const mx of [-span, span]) {
        ctx.beginPath();
        ctx.moveTo(mx - spinW, -7.5);
        ctx.lineTo(mx + spinW, -7.5);
        ctx.stroke();
      }
    }
    ctx.restore();

    // EO/IR Vision AI Object Detection Bounding Box & Classification Label
    if (eo.contrastScore >= 18) {
      const baseW = uavType === 'fixed_wing' ? 22 : uavType === 'dji_mini' ? 12 : 16;
      const baseH = uavType === 'dji_matrice' ? 14 : 11;
      const boxHalfW = Math.max(15, Math.min(44, baseW * uavScale));
      const boxHalfH = Math.max(12, Math.min(30, baseH * uavScale));
      const boxColor =
        eo.status === 'IDENTIFIED' ? '#22c55e' : eo.status === 'RECOGNIZED' ? '#38bdf8' : '#f59e0b';

      ctx.strokeStyle = boxColor;
      ctx.lineWidth = 1.4;
      const corner = 6;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const bx = ux + sx * boxHalfW;
          const by = uy + sy * boxHalfH;
          ctx.beginPath();
          ctx.moveTo(bx - sx * corner, by);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx, by - sy * corner);
          ctx.stroke();
        }
      }

      if (params.aiClassifierEnabled) {
        const tagText = `${eo.aiDetectedClass} ${Math.round(eo.aiConfidencePct)}%`;
        ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tagText).width;
        const tx = Math.max(6, Math.min(w - tw - 12, ux - boxHalfW));
        const ty = Math.max(24, uy - boxHalfH - 4);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
        ctx.fillRect(tx - 2, ty - 9, tw + 5, 11);
        ctx.fillStyle = boxColor;
        ctx.fillText(tagText, tx, ty);

        // Bottom thermal & estimated span tag
        ctx.font = '8px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
        const metaText = `${eo.thermalSignatureC}°C · ${eo.estimatedWingspanM.toFixed(2)}m`;
        ctx.fillText(metaText, tx, Math.min(h - 14, uy + boxHalfH + 10));
      }
    }
  } else if (eo?.isNLOS) {
    // Urban building silhouette blocking camera LOS
    ctx.fillStyle = isIR ? '#1e293b' : '#0f172a';
    ctx.fillRect(cx - 58, 26, 116, h - 26);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - 58, 26, 116, h - 26);
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('NLOS – BỊ TÒA NHÀ CHE KHUẤT', cx - 84, cy);
  }

  // Atmospheric fog overlay for EO mode
  if (mode === 'eo' && params.atmosphere === 'fog') {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Tactical Gimbal Sight Reticle & Azimuth Tape
  const reticleColor = mode === 'ir_white_hot' ? 'rgba(226, 232, 240, 0.72)' : 'rgba(56, 189, 248, 0.72)';
  ctx.strokeStyle = reticleColor;
  ctx.lineWidth = 1;

  // Center mil-dot crosshair with open center gap
  ctx.beginPath();
  ctx.moveTo(cx - 32, cy);
  ctx.lineTo(cx - 8, cy);
  ctx.moveTo(cx + 8, cy);
  ctx.lineTo(cx + 32, cy);
  ctx.moveTo(cx, cy - 26);
  ctx.lineTo(cx, cy - 8);
  ctx.moveTo(cx, cy + 8);
  ctx.lineTo(cx, cy + 26);
  ctx.stroke();

  // Top Azimuth / Mode OSD Telemetry
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillStyle = reticleColor;
  const azText = `AZ ${Math.round(eo?.gimbalAzimuthDeg ?? 0)}°  EL ${(eo?.gimbalElevationDeg ?? 0).toFixed(1)}°`;
  ctx.fillText(azText, 8, 13);
  const modeTag =
    mode === 'eo' ? 'EO-HD' : mode === 'ir_white_hot' ? 'IR-WHOT' : 'IR-IRON';
  ctx.fillText(`${modeTag}  ${params.opticalZoom}X`, w - 82, 13);

  // Compact AI Top-3 Softmax Probability Mini-Overlay (Bottom-Right inside viewfinder)
  if (params.aiClassifierEnabled && eo && eo.aiTopCandidates.length > 0) {
    const panelW = 128;
    const panelH = 44;
    const px = w - panelW - 6;
    const py = h - panelH - 5;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.76)';
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, panelW, panelH);

    ctx.font = '8px "JetBrains Mono", monospace';
    for (let i = 0; i < Math.min(3, eo.aiTopCandidates.length); i++) {
      const c = eo.aiTopCandidates[i];
      const ry = py + 11 + i * 13;
      const barColor = i === 0 ? (eo.status === 'IDENTIFIED' ? '#22c55e' : '#38bdf8') : '#64748b';
      ctx.fillStyle = i === 0 ? '#f1f5f9' : '#94a3b8';
      const shortName = c.label.length > 13 ? c.label.slice(0, 12) : c.label;
      ctx.fillText(shortName, px + 4, ry);
      ctx.fillStyle = barColor;
      ctx.fillText(`${Math.round(c.confidencePct)}%`, px + panelW - 24, ry);
      // Thin confidence bar under each row
      const barW = Math.max(2, ((panelW - 8) * Math.min(100, c.confidencePct)) / 100);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.55)';
      ctx.fillRect(px + 4, ry + 2.5, panelW - 8, 2);
      ctx.fillStyle = barColor;
      ctx.fillRect(px + 4, ry + 2.5, barW, 2);
    }
  }

  // Laser Rangefinder Status bottom-left
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillStyle = eo?.lrfMeasuredM ? '#4ade80' : '#64748b';
  ctx.fillText(
    eo?.lrfMeasuredM ? `LRF: ${Math.round(eo.lrfMeasuredM)} m` : 'LRF: STBY',
    8,
    h - 7
  );
}

/* ============================================================================
 * CANVAS 2D RENDERER 4: RF JAMMER SPECTRUM (1.5 – 6.0 GHz)
 * ============================================================================ */

function renderJammerSpectrum(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: RFJammerParams,
  isAutonomousSilent: boolean,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#050a14';
  ctx.fillRect(0, 0, w, h);

  const padL = 34;
  const padR = 10;
  const padT = 16;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const fMin = 1.5;
  const fMax = 6.0;
  const freqToX = (fGHz: number) => padL + ((fGHz - fMin) / (fMax - fMin)) * plotW;

  const bands = [
    { f1: 1.54, f2: 1.62, label: 'GNSS', active: params.bandGNSS, color: 'rgba(168, 85, 247, 0.18)' },
    { f1: 2.38, f2: 2.52, label: '2.4G', active: params.bandRC24, color: 'rgba(245, 158, 11, 0.18)' },
    { f1: 5.68, f2: 5.9, label: '5.8G', active: params.bandRC58, color: 'rgba(239, 68, 68, 0.18)' },
  ];

  ctx.font = '9px "JetBrains Mono", monospace';
  for (const b of bands) {
    const x1 = freqToX(b.f1);
    const x2 = freqToX(b.f2);
    ctx.fillStyle = b.active ? b.color : 'rgba(51, 65, 85, 0.12)';
    ctx.fillRect(x1, padT, Math.max(8, x2 - x1), plotH);
    ctx.fillStyle = b.active ? '#f8fafc' : '#64748b';
    ctx.fillText(b.label, x1 - 2, padT - 4);
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  for (const f of [1.5, 2.5, 3.5, 4.5, 5.5, 6.0]) {
    const x = freqToX(f);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.fillText(`${f.toFixed(1)}G`, x - 10, h - 6);
  }

  for (let i = 0; i <= 3; i++) {
    const y = padT + (plotH * i) / 3;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
  }
  ctx.fillText('dBm', 6, padT + 8);

  const uavSigPeaks = isAutonomousSilent
    ? [1.575]
    : [1.575, 2.44 + Math.sin(t * 4) * 0.025, 5.79];
  ctx.beginPath();
  const bins = 150;
  for (let i = 0; i <= bins; i++) {
    const f = fMin + ((fMax - fMin) * i) / bins;
    let level = 0.08 + 0.03 * Math.abs(Math.sin(i * 3.2 + t * 15));
    for (const pk of uavSigPeaks) {
      const df = Math.abs(f - pk);
      if (df < 0.14) {
        const peakAmp = pk < 1.8 ? 0.34 : 0.56;
        level = Math.max(level, peakAmp * Math.exp(-Math.pow(df / 0.035, 2)));
      }
    }
    const x = freqToX(f);
    const y = padT + plotH * (1 - level);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (params.txEnabled) {
    const powerNorm = Math.max(
      0,
      Math.min(1, (Math.log10(Math.max(10, params.txPowerW)) - 1) / (Math.log10(500) - 1))
    );
    const powerScale = 0.46 + powerNorm * 0.5;
    const sweepPhase = telem?.rfJammer.sweepPhase ?? (t * 0.85) % 1;

    ctx.beginPath();
    for (let i = 0; i <= bins; i++) {
      const f = fMin + ((fMax - fMin) * i) / bins;
      let jamAmp = 0.05;

      const checkBand = (center: number, width: number, enabled: boolean) => {
        if (!enabled) return 0;
        const df = f - center;
        if (Math.abs(df) > width * 1.4) return 0;

        if (params.waveform === 'barrage') {
          const wall = Math.exp(-Math.pow(df / (width * 0.72), 6));
          return powerScale * 0.82 * wall * (0.9 + 0.1 * Math.sin(i * 5 + t * 28));
        } else if (params.waveform === 'sweeping') {
          const sweepPos = center + (sweepPhase * 2 - 1) * width * 0.85;
          const dist = Math.abs(f - sweepPos);
          return powerScale * 0.94 * Math.exp(-Math.pow(dist / 0.06, 2));
        } else {
          const hopTarget = center + Math.sin(t * 4) * (center > 2 && center < 3 ? 0.025 : 0.01);
          const dist = Math.abs(f - hopTarget);
          return powerScale * 1.0 * Math.exp(-Math.pow(dist / 0.032, 2));
        }
      };

      jamAmp = Math.max(
        jamAmp,
        checkBand(1.575, 0.14, params.bandGNSS),
        checkBand(2.45, 0.22, params.bandRC24),
        checkBand(5.79, 0.24, params.bandRC58)
      );

      const x = freqToX(f);
      const y = padT + plotH * (1 - Math.min(0.98, jamAmp));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.strokeStyle =
      params.waveform === 'smart_hopping'
        ? '#f43f5e'
        : params.waveform === 'sweeping'
          ? '#fb923c'
          : '#f59e0b';
    ctx.lineWidth = 1.9;
    ctx.stroke();

    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.lineTo(padL, padT + plotH);
    ctx.closePath();
    ctx.fillStyle =
      params.waveform === 'smart_hopping'
        ? 'rgba(244, 63, 94, 0.22)'
        : 'rgba(245, 158, 11, 0.2)';
    ctx.fill();
  }

  if (telem?.swarm.enabled) {
    drawSwarmCanvasBadge(ctx, w, telem);
  }
}

function drawSwarmCanvasBadge(
  ctx: CanvasRenderingContext2D,
  w: number,
  telem: SimulationTelemetry
) {
  const { suppressedCount, totalCount, unsuppressedThreatCount } = telem.swarm;
  const label =
    unsuppressedThreatCount > 0
      ? `BẦY ${suppressedCount}/${totalCount} CHẾ ÁP · CÒN ${unsuppressedThreatCount}`
      : `BẦY ${suppressedCount}/${totalCount} ĐÃ VÔ HIỆU`;
  ctx.font = '9px "JetBrains Mono", monospace';
  const bw = ctx.measureText(label).width + 12;
  ctx.fillStyle =
    unsuppressedThreatCount > 0 ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)';
  ctx.fillRect(w - bw - 8, 3, bw, 13);
  ctx.fillStyle = unsuppressedThreatCount > 0 ? '#fbbf24' : '#34d399';
  ctx.fillText(label, w - bw - 2, 12);
}

/* ============================================================================
 * CANVAS 2D RENDERER 5: GNSS SPOOFING L1 CORRELATION PEAK CAPTURE
 * ============================================================================ */

function renderGNSSSpoofingMonitor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: RFJammerParams,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#070614';
  ctx.fillRect(0, 0, w, h);

  const padL = 34;
  const padR = 12;
  const padT = 18;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.4)';
  ctx.lineWidth = 1;
  ctx.font = '9px "JetBrains Mono", monospace';
  for (let i = 0; i <= 4; i++) {
    const x = padL + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillText(`${(i - 2) * 1.0}c`, x - 8, h - 6);
  }
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('GPS L1 C/A Code Phase (Chips)', padL, 12);

  const locked = telem?.rfJammer.spoofLocked ?? false;
  const txOn = params.txEnabled;

  // 1. Authentic Satellite Correlation Triangle (centered at 0 chips, dashed green)
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  const bins = 120;
  for (let i = 0; i <= bins; i++) {
    const u = i / bins;
    const chip = (u - 0.5) * 4; // -2..+2 chips
    const tri = Math.max(0, 1 - Math.abs(chip) / 0.85) * 0.44;
    const noise = 0.05 + 0.02 * Math.sin(i * 2.7 + t * 14);
    const x = padL + u * plotW;
    const y = padT + plotH * (1 - Math.max(noise, tri));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 2. Spoofer Fake Correlation Peak pulling UAV DLL tracking loop away
  if (txOn) {
    const spoofShift = locked ? 0.65 + 0.25 * Math.sin(t * 1.4) : 0.1;
    const spoofHeight = Math.min(0.95, 0.52 + (params.spoofPowerAdvantageDb / 25) * 0.42);

    ctx.beginPath();
    for (let i = 0; i <= bins; i++) {
      const u = i / bins;
      const chip = (u - 0.5) * 4;
      const tri = Math.max(0, 1 - Math.abs(chip - spoofShift) / 0.82) * spoofHeight;
      const noise = 0.06 + 0.025 * Math.cos(i * 3.1 - t * 18);
      const x = padL + u * plotW;
      const y = padT + plotH * (1 - Math.max(noise, tri));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.lineTo(padL, padT + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
    ctx.fill();

    // Label drag-off arrow
    const peakX = padL + ((spoofShift + 2) / 4) * plotW;
    ctx.fillStyle = '#e9d5ff';
    const dirTag =
      params.spoofScenario === 'geofence_push'
        ? `PUSH ${CARDINAL_DIRECTION_META[params.spoofPushDirection].code} ${CARDINAL_DIRECTION_META[params.spoofPushDirection].azimuthDeg
            .toString()
            .padStart(3, '0')}°`
        : 'SPOOF LOCK →';
    ctx.fillText(locked ? dirTag : 'SYNC...', Math.min(w - 94, peakX - 24), padT + 14);
  }

  ctx.fillStyle = '#34d399';
  ctx.fillText('-- Vệ tinh thật', padL + 4, padT + plotH - 6);
  ctx.fillStyle = '#c084fc';
  ctx.fillText('— Tín hiệu giả mạo', padL + 108, padT + plotH - 6);

  if (telem?.swarm.enabled) {
    drawSwarmCanvasBadge(ctx, w, telem);
  }
}

/* ============================================================================
 * CANVAS 2D RENDERER 6: PROTOCOL CYBER TAKEOVER HANDSHAKE & PACKET MONITOR
 * ============================================================================ */

function renderTakeoverMonitor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  params: RFJammerParams,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#040a14';
  ctx.fillRect(0, 0, w, h);

  const phase = telem?.rfJammer.takeoverPhase ?? 'IDLE';
  const pct = Math.round(telem?.rfJammer.takeoverProgressPct ?? 0);
  const protoLabel =
    params.takeoverProtocol === 'ocusync'
      ? 'OcuSync 3.0'
      : params.takeoverProtocol === 'mavlink'
        ? 'MAVLink v2'
        : 'Wi-Fi 802.11 RC';

  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillStyle = '#67e8f9';
  ctx.fillText(`SDR PROTOCOL EXPLOIT · ${protoLabel}`, 12, 16);

  // Handshake Progress Bar
  const barX = 12;
  const barY = 26;
  const barW = w - 24;
  const barH = 12;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.strokeRect(barX, barY, barW, barH);

  const fillColor =
    phase === 'HIJACKED' ? '#22d3ee' : phase === 'BLOCKED' ? '#f59e0b' : '#818cf8';
  ctx.fillStyle = fillColor;
  ctx.fillRect(barX + 1, barY + 1, Math.max(0, ((barW - 2) * pct) / 100), barH - 2);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '9px "JetBrains Mono", monospace';
  const stageText =
    phase === 'HIJACKED'
      ? `CHIẾM QUYỀN THÀNH CÔNG (${pct}%) · PILOT LINK NGẮT`
      : phase === 'INJECTING'
        ? `ĐANG CHÈN GÓI ĐIỀU KHIỂN GIẢ MẠO (${pct}%)...`
        : phase === 'SCANNING'
          ? `ĐANG QUÉT MAC & BẮT TAY GIAO THỨC (${pct}%)...`
          : phase === 'BLOCKED'
            ? 'BỊ CHẶN (NLOS / NGOÀI TẦM / LỆCH HƯỚNG)'
            : 'CHỜ KÍCH HOẠT TX ON ĐỂ CHIẾM QUYỀN';
  ctx.fillText(stageText, 12, 52);

  // Packet Injection Timeline Waterfall (Pilot vs C-UAS SDR packets)
  const laneY1 = 76;
  const laneY2 = 112;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('PILOT RC', 12, laneY1 - 6);
  ctx.fillText('C-UAS SDR', 12, laneY2 - 6);

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
  ctx.beginPath();
  ctx.moveTo(12, laneY1 + 14);
  ctx.lineTo(w - 12, laneY1 + 14);
  ctx.moveTo(12, laneY2 + 14);
  ctx.lineTo(w - 12, laneY2 + 14);
  ctx.stroke();

  const slots = 18;
  const slotW = (w - 24) / slots;
  for (let i = 0; i < slots; i++) {
    const px = 12 + ((i * slotW + t * 55) % (w - 28));
    // Pilot packets: severed / red crossed when hijacked
    ctx.fillStyle =
      phase === 'HIJACKED' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.85)';
    ctx.fillRect(px, laneY1, slotW * 0.45, 10);

    // C-UAS SDR injected packets
    if (params.txEnabled && phase !== 'BLOCKED') {
      const sdrX = 12 + ((i * slotW + t * 88) % (w - 28));
      ctx.fillStyle = phase === 'HIJACKED' ? '#22d3ee' : '#818cf8';
      ctx.fillRect(sdrX, laneY2, slotW * 0.62, 10);
    }
  }

  ctx.fillStyle = phase === 'HIJACKED' ? '#67e8f9' : '#64748b';
  const cmdLabel =
    params.takeoverCommand === 'hover'
      ? 'CMD: TREO TẠI CHỖ (HOVER LOCK)'
      : params.takeoverCommand === 'escort_safe_zone'
        ? 'CMD: ÁP GIẢI VỀ VÙNG AN TOÀN (H)'
        : `CMD: LÁI THỦ CÔNG (${params.takeoverManualAzDeg}° / ${params.takeoverManualDistM}m / H=${params.takeoverManualAltM}m)`;
  ctx.fillText(cmdLabel, 12, h - 8);

  if (telem?.swarm.enabled) {
    drawSwarmCanvasBadge(ctx, w, telem);
  }
}

/* ============================================================================
 * CANVAS 2D RENDERER 6: MULTI-SENSOR FUSION & SLEW-TO-CUE TACTICAL SCOPE
 * ============================================================================ */

function renderSensorFusionScope(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  fusion: SensorFusionParams,
  aesa: AESARadarParams,
  telem: SimulationTelemetry | null
) {
  ctx.fillStyle = '#050a14';
  ctx.fillRect(0, 0, w, h);

  const splitX = Math.floor(w * 0.45);
  const cx = splitX * 0.5;
  const cy = h * 0.52;
  const radius = Math.min(cx - 12, cy - 14);

  // Left: Multi-Sensor Tactical Fusion Scope
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#040e1a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 1;
  for (const frac of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  const ft = telem?.sensorFusion;
  const maxR = ft?.activeMaxRangeM ?? 1200;

  // Radar sweep arc when enabled
  if (fusion.enableRadar) {
    const sweepAz = telem ? telem.aesaRadar.scanAzimuthDeg : (t * aesa.rotationRpm * 6) % 360;
    const sweepRad = ((sweepAz - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, sweepRad - 0.35, sweepRad);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
  }

  // EO/IR Camera FOV Wedge slewing in real time!
  if (fusion.enableEOIR && telem) {
    const gimAz = ft?.gimbalAzimuthDeg ?? 0;
    const halfFov = Math.max(6, (telem.eoIr.horizontalFovDeg || 18) * 0.5);
    const startRad = ((gimAz - halfFov - 90) * Math.PI) / 180;
    const endRad = ((gimAz + halfFov - 90) * Math.PI) / 180;
    const eoR = Math.min(radius, (telem.eoIr.maxIdentificationRangeM / maxR) * radius);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, Math.max(radius * 0.42, eoR), startRad, endRad);
    ctx.closePath();
    ctx.fillStyle = ft?.contributingSensors.eoir
      ? 'rgba(251, 146, 60, 0.28)'
      : 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.strokeStyle = ft?.contributingSensors.eoir ? '#fb923c' : '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Slew-to-Cue dashed vector + Fused UAV Track + Shrinking CEP Covariance Circle
  if (ft && telem) {
    const uNorm = Math.min(0.92, ft.uavDistanceM / maxR);
    const uRad = ((ft.uavAzimuthDeg - 90) * Math.PI) / 180;
    const ux = cx + Math.cos(uRad) * radius * uNorm;
    const uy = cy + Math.sin(uRad) * radius * uNorm;

    if (ft.cueAzimuthDeg !== null && fusion.slewToCueEnabled) {
      ctx.save();
      ctx.strokeStyle = ft.phase === 'FUSED_CONFIRMED' ? '#34d399' : '#facc15';
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ux, uy);
      ctx.stroke();
      ctx.restore();
    }

    // CEP error uncertainty ring around target
    if (ft.activeSensorCount > 0) {
      const cepPx = Math.max(4.5, Math.min(18, (ft.cepErrorM / 40) * 16));
      ctx.beginPath();
      ctx.arc(ux, uy, cepPx, 0, Math.PI * 2);
      ctx.strokeStyle =
        ft.phase === 'FUSED_CONFIRMED'
          ? 'rgba(52, 211, 153, 0.85)'
          : ft.phase === 'OPTICAL_LOCK'
            ? 'rgba(56, 189, 248, 0.85)'
            : 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.fillStyle = ft.phase === 'FUSED_CONFIRMED' ? '#34d399' : '#ef4444';
    ctx.beginPath();
    ctx.arc(ux, uy, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Pilot marker if Remote ID decoded in fusion
    if (ft.pilotGeolocated) {
      const pNorm = Math.min(0.92, telem.rfSensor.remoteId.pilotDistanceM / maxR);
      const pRad = ((telem.rfSensor.remoteId.pilotAzimuthDeg - 90) * Math.PI) / 180;
      const px = cx + Math.cos(pRad) * radius * pNorm;
      const py = cy + Math.sin(pRad) * radius * pNorm;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    }
  }

  ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('FUSION', 7, 12);

  // Vertical divider
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.75)';
  ctx.beginPath();
  ctx.moveTo(splitX, 6);
  ctx.lineTo(splitX, h - 6);
  ctx.stroke();

  // Right: Slew-to-Cue Pipeline & Fused Confidence Telemetry
  const rx = splitX + 10;
  const rw = w - rx - 10;

  ctx.font = 'bold 9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText('SLEW-TO-CUE PIPELINE', rx, 16);

  const rfOn = Boolean(ft?.contributingSensors.rf);
  const radOn = Boolean(ft?.contributingSensors.radar);
  const eoOn = Boolean(ft?.contributingSensors.eoir);

  // 3 compact sensor status pills (canvas boxes)
  const boxW = Math.floor((rw - 8) / 3);
  const rfLabel = ft?.autonomousSilent
    ? 'RF: MÙ'
    : ft?.contributingSensors.remoteId
      ? 'RF+RID'
      : 'RF DF';
  const sensors = [
    {
      label: rfLabel,
      on: rfOn,
      blind: Boolean(ft?.autonomousSilent),
      col: ft?.autonomousSilent ? '#f43f5e' : '#22d3ee',
    },
    { label: 'AESA', on: radOn, blind: false, col: '#34d399' },
    { label: `EO/IR`, on: eoOn, blind: false, col: '#fb923c' },
  ];
  sensors.forEach((s, idx) => {
    const bx = rx + idx * (boxW + 4);
    const by = 24;
    ctx.fillStyle = s.on
      ? 'rgba(15, 23, 42, 0.92)'
      : s.blind
        ? 'rgba(40, 10, 18, 0.72)'
        : 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(bx, by, boxW, 20);
    ctx.strokeStyle = s.on || s.blind ? s.col : 'rgba(71, 85, 105, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, boxW, 20);
    ctx.fillStyle = s.on || s.blind ? s.col : '#64748b';
    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
    ctx.fillText(s.label, bx + 5, by + 13);
  });

  // Animated Cue -> Slew -> Optical Lock flow bar
  const flowY = 58;
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rx, flowY);
  ctx.lineTo(rx + rw, flowY);
  ctx.stroke();

  if (ft && ft.cueSource !== 'NONE' && fusion.slewToCueEnabled) {
    const pulseX = rx + ((t * 95) % rw);
    ctx.fillStyle = ft.phase === 'FUSED_CONFIRMED' ? '#34d399' : '#facc15';
    ctx.beginPath();
    ctx.arc(pulseX, flowY, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.font = '8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  const cueTag =
    ft?.cueSource === 'FUSED_RF_RADAR'
      ? 'CUE: RF + AESA → EO/IR'
      : ft?.cueSource === 'AESA_RADAR'
        ? 'CUE: AESA → EO/IR'
        : ft?.cueSource === 'RF_REMOTE_ID'
          ? 'CUE: REMOTE ID → EO/IR'
          : ft?.cueSource === 'RF_DF'
            ? 'CUE: RF DF → EO/IR'
            : fusion.slewToCueEnabled
              ? 'CUE: ĐANG CHỜ TÍN HIỆU'
              : 'SLEW-TO-CUE: TẮT (QUÉT TỰ DO)';
  ctx.fillText(cueTag, rx, 73);

  // Confidence bar
  const confPct = ft?.fusedConfidencePct ?? 0;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`ĐỘ TIN CẬY HỢP NHẤT: ${confPct.toFixed(1)}%`, rx, 91);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(rx, 96, rw, 8);
  ctx.fillStyle =
    confPct >= 90 ? '#10b981' : confPct >= 70 ? '#38bdf8' : confPct > 0 ? '#f59e0b' : '#334155';
  ctx.fillRect(rx, 96, (rw * Math.min(100, confPct)) / 100, 8);
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
  ctx.strokeRect(rx, 96, rw, 8);

  // Bottom track diagnostics
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(
    `AI: ${ft?.aiClassification ?? '--'}`,
    rx,
    120
  );
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(
    `GIMBAL ${Math.round(ft?.gimbalAzimuthDeg ?? 0).toString().padStart(3, '0')}° / EL ${Math.round(ft?.gimbalElevationDeg ?? 0)}° · ${ft?.effectiveZoom ?? 12}x`,
    rx,
    136
  );
}
