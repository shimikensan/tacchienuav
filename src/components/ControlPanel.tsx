import React from 'react';
import {
  Bird,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Crosshair,
  Layers,
  MapPin,
  Power,
  Radar,
  Radio,
  RotateCcw,
  Route,
  Satellite,
  ScanEye,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  Zap,
} from 'lucide-react';
import type {
  AESAArrayConfig,
  AESABand,
  AESARadarParams,
  CardinalDirection,
  CountermeasureMode,
  CuePrioritySource,
  EOIRAtmosphere,
  EOIRCameraParams,
  EOIRSensorMode,
  JammerWaveform,
  RFEnvironment,
  RFJammerParams,
  RFScanBand,
  RFSensorParams,
  RemoteIdProtocol,
  SensorFusionParams,
  SimulationTelemetry,
  SpoofingScenario,
  SubsystemId,
  SwarmConfig,
  SwarmFormation,
  SwarmJammerPolicy,
  TakeoverCommand,
  UAVTargetType,
  WeatherCondition,
} from '../types/cuas';
import { CARDINAL_DIRECTION_META, UAV_TARGET_SPECS, getRFJammerMetrics } from '../utils/physics';

interface ControlPanelProps {
  subsystem: SubsystemId;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  rfSensor: RFSensorParams;
  onChangeRFSensor: (patch: Partial<RFSensorParams>) => void;
  aesaRadar: AESARadarParams;
  onChangeAESARadar: (patch: Partial<AESARadarParams>) => void;
  eoIr: EOIRCameraParams;
  onChangeEOIR: (patch: Partial<EOIRCameraParams>) => void;
  rfJammer: RFJammerParams;
  onChangeRFJammer: (patch: Partial<RFJammerParams>) => void;
  sensorFusion: SensorFusionParams;
  onChangeSensorFusion: (patch: Partial<SensorFusionParams>) => void;
  swarm: SwarmConfig;
  onChangeSwarm: (patch: Partial<SwarmConfig>) => void;
  telemetry: SimulationTelemetry | null;
  onResetUAV: () => void;
  onSwitchSubsystem?: (sub: SubsystemId) => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  subsystem,
  collapsed,
  onToggleCollapsed,
  rfSensor,
  onChangeRFSensor,
  aesaRadar,
  onChangeAESARadar,
  eoIr,
  onChangeEOIR,
  rfJammer,
  onChangeRFJammer,
  sensorFusion,
  onChangeSensorFusion,
  swarm,
  onChangeSwarm,
  telemetry,
  onResetUAV,
  onSwitchSubsystem,
}) => {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapsed}
        className="fixed top-16 right-3 z-20 flex items-center gap-2 rounded-lg border border-slate-700/85 bg-slate-900/85 px-3 py-2 text-xs font-medium text-slate-200 backdrop-blur-md shadow-xl hover:bg-slate-800/90 hover:text-white transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4 text-sky-400" />
        <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
        <span className="whitespace-nowrap">Thông số kỹ thuật</span>
      </button>
    );
  }

  const cmMode = rfJammer.countermeasureMode;

  return (
    <aside
      aria-label="Bảng điều khiển thông số"
      className="fixed top-16 right-3 bottom-3 z-20 w-[324px] flex flex-col rounded-lg border border-slate-700/85 bg-slate-900/80 backdrop-blur-md shadow-2xl overflow-hidden"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-700/80 bg-slate-950/60 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {subsystem === 'rf-sensor' && <Radio className="w-4 h-4 text-cyan-400 shrink-0" />}
          {subsystem === 'aesa-radar' && <Radar className="w-4 h-4 text-emerald-400 shrink-0" />}
          {subsystem === 'eo-ir' && <Camera className="w-4 h-4 text-orange-400 shrink-0" />}
          {subsystem === 'sensor-fusion' && <Layers className="w-4 h-4 text-sky-400 shrink-0" />}
          {subsystem === 'rf-jammer' && cmMode === 'jamming' && (
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          {subsystem === 'rf-jammer' && cmMode === 'gnss_spoofing' && (
            <Satellite className="w-4 h-4 text-purple-400 shrink-0" />
          )}
          {subsystem === 'rf-jammer' && cmMode === 'takeover' && (
            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
          )}
          <h2 className="text-xs font-semibold tracking-wide text-slate-100 truncate">
            {subsystem === 'rf-sensor' && 'Cấu hình Cảm biến RF'}
            {subsystem === 'aesa-radar' && 'Cấu hình Radar AESA'}
            {subsystem === 'eo-ir' && 'Cấu hình Camera EO/IR AI'}
            {subsystem === 'sensor-fusion' && 'Hợp nhất Cảm biến & Slew-to-Cue'}
            {subsystem === 'rf-jammer' && cmMode === 'jamming' && 'Chế áp: Gây nhiễu RF'}
            {subsystem === 'rf-jammer' && cmMode === 'gnss_spoofing' && 'Chế áp: GNSS Spoofing'}
            {subsystem === 'rf-jammer' && cmMode === 'takeover' && 'Chế áp: Cyber Takeover'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Thu gọn bảng thông số"
          className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Parameter Controls */}
      <div className="flex-1 overflow-y-auto hud-scroll px-3.5 py-3 space-y-4 text-xs">
        {subsystem === 'rf-sensor' && (
          <>
            {/* UAV Flight Mode (RC Active vs Autonomous RF-Silent) */}
            <div className="space-y-2 rounded-md border border-slate-700/80 bg-slate-950/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                  <Route className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Chế độ bay UAV (Kịch bản RF)
                </span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    rfSensor.uavFlightMode === 'autonomous_silent'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                  }`}
                >
                  {rfSensor.uavFlightMode === 'autonomous_silent' ? '0 mW TX' : 'PHÁT RF'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-900/90 border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeRFSensor({ uavFlightMode: 'rc_active' })}
                  className={`py-1.5 px-1.5 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfSensor.uavFlightMode === 'rc_active'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Điều khiển RC (Phát RF)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRFSensor({ uavFlightMode: 'autonomous_silent' })}
                  className={`py-1.5 px-1.5 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfSensor.uavFlightMode === 'autonomous_silent'
                      ? 'bg-rose-500/25 text-rose-200 border border-rose-500/60'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Bay tự hành (Im lặng RF)
                </button>
              </div>

              {rfSensor.uavFlightMode === 'autonomous_silent' && (
                <div className="rounded border border-rose-500/40 bg-rose-950/30 p-2 space-y-2">
                  <div className="flex items-start gap-1.5 text-[10.5px] text-rose-200 leading-relaxed">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Nhược điểm cảm biến RF:</strong> UAV bay theo lộ trình lập trình sẵn (INS/GNSS), tắt hoàn toàn liên kết RC, video &amp; Remote ID nên trạm RF bị mù hoàn toàn dù UAV đang bay ngay trong vùng phủ.
                    </span>
                  </div>
                  {onSwitchSubsystem && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSwitchSubsystem('aesa-radar')}
                        className="py-1 px-2 rounded border border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-[10px] font-medium transition-colors cursor-pointer"
                      >
                        Kiểm tra Radar AESA
                      </button>
                      <button
                        type="button"
                        onClick={() => onSwitchSubsystem('sensor-fusion')}
                        className="py-1 px-2 rounded border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-[10px] font-medium transition-colors cursor-pointer"
                      >
                        Mở Hợp nhất Fusion
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Antenna Type */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Loại ăng-ten thu</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeRFSensor({ antennaType: 'omni' })}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfSensor.antennaType === 'omni'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Đẳng hướng 360°
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRFSensor({ antennaType: 'sector' })}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfSensor.antennaType === 'sector'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Định hướng Sector
                </button>
              </div>
            </div>

            {rfSensor.antennaType === 'sector' && (
              <SliderField
                label="Góc phương vị Sector"
                valueText={`${rfSensor.sectorAzimuthDeg}°`}
                min={0}
                max={360}
                step={5}
                value={rfSensor.sectorAzimuthDeg}
                onChange={(v) => onChangeRFSensor({ sectorAzimuthDeg: v })}
              />
            )}

            {/* Antenna Gain Gr -> Friis Range vs Cone of Silence */}
            <div className="space-y-1.5">
              <SliderField
                label="Độ lợi ăng-ten (Gr)"
                valueText={`${rfSensor.antennaGainDbi.toFixed(1)} dBi`}
                min={0}
                max={18}
                step={0.5}
                value={rfSensor.antennaGainDbi}
                onChange={(v) => onChangeRFSensor({ antennaGainDbi: v })}
              />
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                <span>
                  Vùng mù đỉnh:{' '}
                  <strong className="text-rose-400">
                    ±{Math.round(telemetry?.rfSensor.coneOfSilenceHalfAngleDeg ?? 28)}°
                  </strong>
                </span>
                <span>
                  Tầm ngang:{' '}
                  <strong className="text-cyan-300">
                    {Math.round(telemetry?.rfSensor.maxRangeM ?? 900)} m
                  </strong>
                </span>
              </div>
            </div>

            {/* Scan Band */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Băng tần quét RF</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(['900', '2400', '5800'] as RFScanBand[]).map((band) => (
                  <button
                    key={band}
                    type="button"
                    onClick={() => onChangeRFSensor({ scanBandMHz: band })}
                    className={`py-1.5 rounded font-mono text-[11px] tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                      rfSensor.scanBandMHz === band
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {band === '900' ? '900 MHz' : band === '2400' ? '2.4 GHz' : '5.8 GHz'}
                  </button>
                ))}
              </div>
            </div>

            {/* Receiver Sensitivity */}
            <SliderField
              label="Độ nhạy máy thu"
              valueText={`${rfSensor.sensitivityDbm} dBm`}
              min={-110}
              max={-75}
              step={1}
              value={rfSensor.sensitivityDbm}
              onChange={(v) => onChangeRFSensor({ sensitivityDbm: v })}
            />

            {/* Propagation Environment */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300">Môi trường truyền sóng</span>
                <span className="font-mono tabular-nums text-[10px] text-slate-400">
                  n = {telemetry?.rfSensor.pathLossExponent.toFixed(2) ?? '2.15'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'open', label: 'Quang đãng' },
                    { id: 'suburban', label: 'Ngoại ô' },
                    { id: 'urban', label: 'Đô thị dày' },
                  ] as { id: RFEnvironment; label: string }[]
                ).map((env) => (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => onChangeRFSensor({ environment: env.id })}
                    className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      rfSensor.environment === env.id
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {env.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Remote ID Decoder (ASTM F3411 / DJI DroneID) */}
            <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Giải mã Remote ID (UAV & Pilot)
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rfSensor.remoteIdEnabled}
                  onClick={() => onChangeRFSensor({ remoteIdEnabled: !rfSensor.remoteIdEnabled })}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    rfSensor.remoteIdEnabled
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {rfSensor.remoteIdEnabled ? 'RID ON' : 'RID OFF'}
                </button>
              </div>

              {rfSensor.remoteIdEnabled && (
                <>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                    {(
                      [
                        { id: 'dji_droneid', label: 'DJI DroneID' },
                        { id: 'wifi_nan', label: 'Wi-Fi NAN' },
                        { id: 'ble5_lr', label: 'BLE 5 LR' },
                      ] as { id: RemoteIdProtocol; label: string }[]
                    ).map((proto) => (
                      <button
                        key={proto.id}
                        type="button"
                        onClick={() => onChangeRFSensor({ remoteIdProtocol: proto.id })}
                        className={`py-1.5 px-1 rounded text-[10px] font-mono font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          rfSensor.remoteIdProtocol === proto.id
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {proto.label}
                      </button>
                    ))}
                  </div>

                  {/* Live Decoded Remote ID Packet Card (Single UAV or Full Swarm Table) */}
                  {(() => {
                    const rid = telemetry?.rfSensor.remoteId;
                    const isSilent =
                      rfSensor.uavFlightMode === 'autonomous_silent' ||
                      telemetry?.rfSensor.status === 'RF_SILENT';
                    const swarmActive = Boolean(telemetry?.swarm.enabled);
                    const swarmTargets = telemetry?.swarm.targets ?? [];
                    const swarmDecodedCount = telemetry?.swarm.remoteIdDecodedCount ?? 0;
                    const swarmRfCount = telemetry?.swarm.rfDetectedCount ?? 0;

                    if (swarmActive && telemetry) {
                      return (
                        <div
                          className={`rounded-md border bg-slate-950/85 p-2.5 space-y-2 ${
                            isSilent ? 'border-rose-500/45' : 'border-emerald-500/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                            <span
                              className={`font-bold ${
                                isSilent ? 'text-rose-300' : 'text-emerald-300'
                              }`}
                            >
                              {isSilent
                                ? `MÙ RF (TỰ HÀNH): 0/${telemetry.swarm.totalCount} GIẢI MÃ`
                                : `BẦY ĐÀN RID: ${swarmDecodedCount}/${telemetry.swarm.totalCount} GIẢI MÃ`}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border shrink-0 ${
                                isSilent
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                  : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                              }`}
                            >
                              {isSilent
                                ? '0 mW TX'
                                : `RF ${swarmRfCount}/${telemetry.swarm.totalCount}`}
                            </span>
                          </div>

                          {isSilent && (
                            <p className="text-[10px] leading-relaxed text-rose-200/90">
                              Bầy đàn bay tự hành tắt phát xạ RF &amp; Remote ID nên không thể phát hiện hay giải mã bất kỳ UAV/Pilot nào.
                            </p>
                          )}

                          <div className="max-h-44 overflow-y-auto hud-scroll space-y-1 pr-0.5">
                            {swarmTargets.map((tgt) => {
                              const ok = !isSilent && tgt.remoteIdStatus === 'DECODED';
                              const silentRow = isSilent || tgt.rfStatus === 'RF_SILENT';
                              const badgeCls = ok
                                ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                                : silentRow
                                  ? 'border-rose-500/35 bg-rose-950/25 text-rose-200'
                                  : tgt.remoteIdStatus === 'BAND_MISMATCH' ||
                                      tgt.remoteIdStatus === 'WEAK_SIGNAL'
                                    ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                                    : 'border-slate-800 bg-slate-900/70 text-slate-500';
                              const statusLabel = ok
                                ? `CRC ${tgt.remoteIdCrcValidPct.toFixed(0)}%`
                                : silentRow
                                  ? 'MÙ RF (0 mW)'
                                  : tgt.remoteIdStatus === 'BAND_MISMATCH'
                                    ? 'LỆCH BAND'
                                    : tgt.remoteIdStatus === 'WEAK_SIGNAL'
                                      ? 'SNR YẾU'
                                      : 'MẤT KHÓA';

                              return (
                                <div
                                  key={tgt.id}
                                  className={`rounded border px-2 py-1 font-mono text-[9.5px] tabular-nums space-y-0.5 ${badgeCls}`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-bold truncate">
                                      {tgt.id} · {ok ? tgt.remoteIdUasId : '---'}
                                    </span>
                                    <span className="font-semibold shrink-0">{statusLabel}</span>
                                  </div>
                                  {ok ? (
                                    <div className="flex items-center justify-between gap-1 text-[9px] text-slate-300">
                                      <span>
                                        UAV {Math.round(tgt.distanceM)}m ({Math.round(tgt.azimuthDeg)}°)
                                      </span>
                                      <span className="text-emerald-300">
                                        PLT {Math.round(tgt.remoteIdPilotDistanceM)}m ({Math.round(tgt.remoteIdPilotAzimuthDeg)}°)
                                      </span>
                                    </div>
                                  ) : silentRow ? (
                                    <div className="text-[9px] text-rose-300/80">
                                      Không phát sóng Remote ID · Không giải mã được UAV &amp; Pilot
                                    </div>
                                  ) : (
                                    <div className="text-[9px] text-slate-400">
                                      Cự ly {Math.round(tgt.distanceM)}m · {Math.round(tgt.azimuthDeg)}° · Rx {tgt.rfRxPowerDbm.toFixed(0)} dBm
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    const decoded = !isSilent && rid?.status === 'DECODED';
                    return (
                      <div
                        className={`rounded-md border bg-slate-950/85 p-2.5 space-y-2 ${
                          isSilent ? 'border-rose-500/45' : 'border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                          <span className="font-bold text-slate-200 truncate">
                            {decoded && rid ? rid.uasId : '---'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold shrink-0 ${
                              decoded
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : isSilent
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/45'
                                  : rid?.status === 'BAND_MISMATCH' || rid?.status === 'WEAK_SIGNAL'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {decoded && rid
                              ? `CRC ${rid.crcValidPct.toFixed(1)}% · ${rid.packetRateHz.toFixed(0)} Hz`
                              : isSilent
                                ? 'MÙ RF (TỰ HÀNH)'
                                : rid?.status === 'BAND_MISMATCH'
                                  ? 'LỆCH BĂNG TẦN'
                                  : rid?.status === 'WEAK_SIGNAL'
                                    ? 'SNR YẾU'
                                    : 'CHƯA KHÓA'}
                          </span>
                        </div>

                        {decoded && rid ? (
                          <div className="space-y-1.5 text-[10px] font-mono tabular-nums">
                            <div className="text-[9.5px] text-slate-400 flex items-center justify-between">
                              <span className="truncate">{rid.uavModel}</span>
                              <span className="shrink-0">{rid.channelLabel}</span>
                            </div>

                            {/* Decoded UAV Location */}
                            <div className="rounded bg-slate-900/90 border border-cyan-500/25 px-2 py-1.5 space-y-0.5">
                              <div className="flex items-center justify-between text-cyan-300 font-semibold">
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  Vị trí UAV (GPS)
                                </span>
                                <span>
                                  {Math.round(rid.uavAltM)}m · {rid.uavSpeedMs.toFixed(1)} m/s
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-slate-200">
                                <span>
                                  {rid.uavLat.toFixed(5)}°N, {rid.uavLng.toFixed(5)}°E
                                </span>
                                <span className="text-slate-400">
                                  HDG {Math.round(rid.uavHeadingDeg)}°
                                </span>
                              </div>
                            </div>

                            {/* Decoded Operator / Pilot Location */}
                            <div className="rounded bg-slate-900/90 border border-emerald-500/35 px-2 py-1.5 space-y-0.5">
                              <div className="flex items-center justify-between text-emerald-300 font-semibold">
                                <span className="flex items-center gap-1">
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                  Vị trí Pilot (Operator)
                                </span>
                                <span>
                                  {Math.round(rid.pilotDistanceM)}m · {Math.round(rid.pilotAzimuthDeg)}°
                                </span>
                              </div>
                              <div className="text-slate-100">
                                {rid.pilotLat.toFixed(5)}°N, {rid.pilotLng.toFixed(5)}°E
                              </div>
                            </div>
                          </div>
                        ) : (
                          <p
                            className={`text-[10px] leading-relaxed ${
                              isSilent ? 'text-rose-200/90' : 'text-slate-400'
                            }`}
                          >
                            {isSilent
                              ? 'UAV đang bay tự hành (tắt phát xạ RF & Remote ID 0 mW) — Không phát hiện được gói tin Remote ID để định vị UAV và Pilot.'
                              : rid?.status === 'BAND_MISMATCH'
                                ? `Giao thức ${rid.protocolLabel} phát trên băng 2.4 GHz${
                                    rfSensor.remoteIdProtocol !== 'ble5_lr' ? ' / 5.8 GHz' : ''
                                  }. Hãy chuyển băng tần quét để giải mã.`
                                : rid?.status === 'WEAK_SIGNAL'
                                  ? `Cần biên SNR ≥ +${rid.requiredSnrDb.toFixed(1)} dB để giải điều chế gói Remote ID (tăng độ lợi Gr hoặc giảm cự ly).`
                                  : 'Chưa thu được tín hiệu mang của UAV để giải mã vị trí UAV và Pilot.'}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Simulated Pilot Hiding Position Controls */}
                  <div
                    className={`space-y-2.5 pt-1 transition-opacity ${
                      rfSensor.uavFlightMode === 'autonomous_silent'
                        ? 'opacity-45 pointer-events-none'
                        : ''
                    }`}
                  >
                    {rfSensor.uavFlightMode === 'autonomous_silent' && (
                      <div className="text-[10px] font-mono text-rose-300/90">
                        Chế độ tự hành: Không có liên kết Pilot &amp; Remote ID
                      </div>
                    )}
                    <SliderField
                      label="Phương vị vị trí Pilot"
                      valueText={`${rfSensor.pilotAzimuthDeg}°`}
                      min={0}
                      max={360}
                      step={5}
                      value={rfSensor.pilotAzimuthDeg}
                      accent="emerald"
                      onChange={(v) => onChangeRFSensor({ pilotAzimuthDeg: v })}
                    />
                    <SliderField
                      label="Cự ly Pilot đến trạm RF"
                      valueText={`${rfSensor.pilotDistanceM} m`}
                      min={150}
                      max={1200}
                      step={25}
                      value={rfSensor.pilotDistanceM}
                      accent="emerald"
                      onChange={(v) => onChangeRFSensor({ pilotDistanceM: v })}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Quick Swarm Scenario Toggle inside RF Sensor */}
            <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                  <ShieldAlert className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Giải mã Bầy đàn UAV ({swarm.count} chiếc)</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={swarm.enabled}
                  onClick={() => onChangeSwarm({ enabled: !swarm.enabled })}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    swarm.enabled
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/60'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {swarm.enabled ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              {swarm.enabled && (
                <div className="rounded-md border border-cyan-500/30 bg-slate-950/75 p-2.5 space-y-2">
                  <SliderField
                    label="Số lượng UAV bầy đàn"
                    valueText={`${swarm.count} chiếc`}
                    min={4}
                    max={12}
                    step={1}
                    value={swarm.count}
                    accent="cyan"
                    onChange={(v) => onChangeSwarm({ count: v })}
                  />
                  <div className="grid grid-cols-3 gap-1 p-1 rounded bg-slate-900/90 border border-slate-800">
                    {(
                      [
                        { id: 'converging_wave', label: 'Vây ép 360°' },
                        { id: 'pincer_flank', label: 'Gọng kìm' },
                        { id: 'saturated_corridor', label: 'Mũi tên' },
                      ] as { id: SwarmFormation; label: string }[]
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        type="button"
                        onClick={() => onChangeSwarm({ formation: fm.id })}
                        className={`py-1 px-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          swarm.formation === fm.id
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {fm.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* UAV Trajectory */}
            <div className="pt-2.5 border-t border-slate-800 space-y-3">
              <div className="text-[11px] font-semibold text-slate-200">Điều khiển quỹ đạo UAV</div>
              <SliderField
                label="Khoảng cách quỹ đạo"
                valueText={`${rfSensor.uavOrbitDistanceM} m`}
                min={60}
                max={1600}
                step={20}
                value={rfSensor.uavOrbitDistanceM}
                onChange={(v) => onChangeRFSensor({ uavOrbitDistanceM: v })}
              />
              <SliderField
                label="Độ cao bay UAV"
                valueText={`${rfSensor.uavAltitudeM} m`}
                min={20}
                max={1000}
                step={10}
                value={rfSensor.uavAltitudeM}
                onChange={(v) => onChangeRFSensor({ uavAltitudeM: v })}
              />
            </div>
          </>
        )}

        {subsystem === 'aesa-radar' && (
          <>
            {/* Phased Array Configuration: Static 120° / Mechanical Rotating 360° / Multi-Radar 3×120° & 4×90° */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300">Cấu hình mảng pha AESA</span>
                <span className="font-mono text-[10px] text-emerald-300">
                  {aesaRadar.arrayConfig === 'single-120'
                    ? `Phủ ${aesaRadar.sectorSpanDeg}° × ${aesaRadar.maxElevationDeg}°`
                    : 'Phủ kín 360°'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'single-120', label: '1 Mặt tĩnh' },
                    { id: 'rotating-360', label: 'Radar quay (360°)' },
                    { id: 'tri-360', label: '3 Radar ghép (360°)' },
                    { id: 'quad-360', label: '4 Radar ghép (360°)' },
                  ] as { id: AESAArrayConfig; label: string }[]
                ).map((cfgOpt) => (
                  <button
                    key={cfgOpt.id}
                    type="button"
                    onClick={() => onChangeAESARadar({ arrayConfig: cfgOpt.id })}
                    className={`py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      aesaRadar.arrayConfig === cfgOpt.id
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {cfgOpt.label}
                  </button>
                ))}
              </div>
            </div>

            {aesaRadar.arrayConfig === 'single-120' && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-950/20 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                  <span className="font-semibold uppercase tracking-wide">
                    Hình học chùm quét 1 mặt tĩnh
                  </span>
                  <span>
                    AZ {aesaRadar.sectorSpanDeg}° · EL {aesaRadar.maxElevationDeg}°
                  </span>
                </div>
                <SliderField
                  label="Góc hướng mặt mảng pha"
                  valueText={`${aesaRadar.arrayAzimuthDeg}°`}
                  min={0}
                  max={360}
                  step={5}
                  value={aesaRadar.arrayAzimuthDeg}
                  accent="emerald"
                  onChange={(v) => onChangeAESARadar({ arrayAzimuthDeg: v })}
                />
                <SliderField
                  label="Góc mở phương vị (Azimuth)"
                  valueText={`${aesaRadar.sectorSpanDeg}° (±${Math.round(aesaRadar.sectorSpanDeg / 2)}°)`}
                  min={30}
                  max={150}
                  step={5}
                  value={aesaRadar.sectorSpanDeg}
                  accent="emerald"
                  onChange={(v) => onChangeAESARadar({ sectorSpanDeg: v })}
                />
                <SliderField
                  label="Góc ngẩng quét (Elevation)"
                  valueText={`${aesaRadar.maxElevationDeg}° (Mù ±${90 - aesaRadar.maxElevationDeg}°)`}
                  min={15}
                  max={80}
                  step={1}
                  value={aesaRadar.maxElevationDeg}
                  accent="emerald"
                  onChange={(v) => onChangeAESARadar({ maxElevationDeg: v })}
                />
              </div>
            )}

            {aesaRadar.arrayConfig === 'rotating-360' && (
              <div className="space-y-1.5">
                <SliderField
                  label="Tốc độ quay cơ học"
                  valueText={`${aesaRadar.rotationRpm} vòng/phút`}
                  min={6}
                  max={60}
                  step={2}
                  value={aesaRadar.rotationRpm}
                  accent="emerald"
                  onChange={(v) => onChangeAESARadar({ rotationRpm: v })}
                />
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                  <span>Chu kỳ quét 360°: {(60 / aesaRadar.rotationRpm).toFixed(1)} s</span>
                  <span className="text-emerald-300">
                    Hướng hiện tại: {Math.round(telemetry?.aesaRadar.scanAzimuthDeg ?? 0).toString().padStart(3, '0')}°
                  </span>
                </div>
              </div>
            )}

            {(aesaRadar.arrayConfig === 'tri-360' || aesaRadar.arrayConfig === 'quad-360') && (
              <div className="rounded-md border border-emerald-500/25 bg-emerald-950/20 px-2.5 py-1.5 text-[10px] text-emerald-200/90 leading-relaxed">
                {aesaRadar.arrayConfig === 'tri-360'
                  ? '3 mặt mảng pha tĩnh lệch 120° (0° · 120° · 240°) quét điện tử đồng thời phủ kín 360°.'
                  : '4 mặt mảng pha tĩnh lệch 90° (0° · 90° · 180° · 270°) phủ kín 360° liên tục, giảm suy hao quét biên.'}
              </div>
            )}

            {/* Band & Weather */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300">Băng tần Radar</span>
                <span className="font-mono tabular-nums text-[10px] text-slate-400">
                  λ = {telemetry?.aesaRadar.wavelengthMm.toFixed(1) ?? '31.6'} mm
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(['S', 'X', 'Ku'] as AESABand[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => onChangeAESARadar({ band: b })}
                    className={`py-1.5 rounded font-mono text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                      aesaRadar.band === b
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {b}-Band
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Điều kiện thời tiết</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'clear', label: 'Quang đãng' },
                    { id: 'moderate_rain', label: 'Mưa vừa' },
                    { id: 'storm', label: 'Mưa bão' },
                  ] as { id: WeatherCondition; label: string }[]
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChangeAESARadar({ weather: w.id })}
                    className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      aesaRadar.weather === w.id
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Power, Gain, Max Elevation, RCS */}
            <div className="space-y-1.5">
              <SliderField
                label="Công suất phát (Pt)"
                valueText={`${aesaRadar.txPowerW} W`}
                min={50}
                max={1000}
                step={25}
                value={aesaRadar.txPowerW}
                accent="emerald"
                onChange={(v) => onChangeAESARadar({ txPowerW: v })}
              />
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                <span>
                  Tầm quét Radar (Rmax):{' '}
                  <strong className="text-emerald-300">
                    {Math.round(telemetry?.aesaRadar.maxRangeM ?? 1130)} m
                  </strong>
                </span>
                <span>
                  Suy hao mưa:{' '}
                  <strong className="text-slate-300">
                    -{(telemetry?.aesaRadar.weatherLossDb ?? 0.5).toFixed(1)} dB
                  </strong>
                </span>
              </div>
            </div>

            <SliderField
              label="Độ lợi mảng pha (G)"
              valueText={`${aesaRadar.antennaGainDb} dB`}
              min={20}
              max={38}
              step={1}
              value={aesaRadar.antennaGainDb}
              accent="emerald"
              onChange={(v) => onChangeAESARadar({ antennaGainDb: v })}
            />

            {aesaRadar.arrayConfig !== 'single-120' && (
              <SliderField
                label="Góc ngẩng tối đa"
                valueText={`${aesaRadar.maxElevationDeg}° (Mù ±${90 - aesaRadar.maxElevationDeg}°)`}
                min={15}
                max={80}
                step={1}
                value={aesaRadar.maxElevationDeg}
                accent="emerald"
                onChange={(v) => onChangeAESARadar({ maxElevationDeg: v })}
              />
            )}

            <SliderField
              label="Tiết diện phản xạ RCS UAV"
              valueText={`${aesaRadar.uavRcsM2.toFixed(3)} m²`}
              min={0.005}
              max={0.5}
              step={0.005}
              value={aesaRadar.uavRcsM2}
              accent="emerald"
              onChange={(v) => onChangeAESARadar({ uavRcsM2: v })}
            />

            {/* Clutter Birds Toggle */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex items-center gap-2 text-slate-200">
                <Bird className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-[11px] font-medium">Mục tiêu nhiễu Chim trời</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aesaRadar.enableBirds}
                onClick={() => onChangeAESARadar({ enableBirds: !aesaRadar.enableBirds })}
                className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                  aesaRadar.enableBirds
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {aesaRadar.enableBirds ? 'BẬT' : 'TẮT'}
              </button>
            </div>

            {/* Swarm Scenario & AESA Radar Channel Allocation Matrix */}
            <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Tấn công bầy đàn UAV & Kênh AESA</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={swarm.enabled}
                  onClick={() => onChangeSwarm({ enabled: !swarm.enabled })}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    swarm.enabled
                      ? 'bg-rose-500/25 text-rose-200 border border-rose-500/60'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {swarm.enabled ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              {swarm.enabled && (
                <div className="rounded-md border border-rose-500/30 bg-slate-950/75 p-2.5 space-y-2.5">
                  <SliderField
                    label="Số lượng UAV bầy đàn"
                    valueText={`${swarm.count} chiếc`}
                    min={4}
                    max={12}
                    step={1}
                    value={swarm.count}
                    accent="emerald"
                    onChange={(v) => onChangeSwarm({ count: v })}
                  />

                  <div className="space-y-1">
                    <div className="text-[10.5px] font-medium text-slate-300">Đội hình tấn công bầy đàn</div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded bg-slate-900/90 border border-slate-800">
                      {(
                        [
                          { id: 'converging_wave', label: 'Vây ép 360°' },
                          { id: 'pincer_flank', label: 'Gọng kìm' },
                          { id: 'saturated_corridor', label: 'Mũi tên' },
                        ] as { id: SwarmFormation; label: string }[]
                      ).map((fm) => (
                        <button
                          key={fm.id}
                          type="button"
                          onClick={() => onChangeSwarm({ formation: fm.id })}
                          className={`py-1 px-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            swarm.formation === fm.id
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {fm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <SliderField
                    label="Số kênh bám bắt tối đa (TWS)"
                    valueText={`${swarm.radarMaxChannels} kênh`}
                    min={2}
                    max={12}
                    step={1}
                    value={swarm.radarMaxChannels}
                    accent="emerald"
                    onChange={(v) => onChangeSwarm({ radarMaxChannels: v })}
                  />

                  {telemetry && (
                    <div className="pt-1.5 border-t border-slate-800/90 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                        <span className="text-slate-400">
                          PHÂN BỔ KÊNH:{' '}
                          <strong
                            className={
                              telemetry.swarm.queuedOverflowCount > 0
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }
                          >
                            {telemetry.swarm.lockedCount}/{telemetry.swarm.radarMaxChannels}
                          </strong>
                        </span>
                        <span className="text-slate-400">
                          CHỜ:{' '}
                          <strong
                            className={
                              telemetry.swarm.queuedOverflowCount > 0
                                ? 'text-amber-300'
                                : 'text-slate-300'
                            }
                          >
                            {telemetry.swarm.queuedOverflowCount}
                          </strong>{' '}
                          · MÙ:{' '}
                          <strong className="text-slate-400">
                            {Math.max(
                              0,
                              telemetry.swarm.totalCount - telemetry.swarm.detectedCount
                            )}
                          </strong>
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            telemetry.swarm.queuedOverflowCount > 0
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round(telemetry.swarm.channelUtilizationPct))}%`,
                          }}
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-1 pt-0.5 font-mono text-[9.5px] tabular-nums">
                        {telemetry.swarm.targets.map((tgt) => {
                          const badgeCls =
                            tgt.radarChannelState === 'LOCKED'
                              ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                              : tgt.radarChannelState === 'SATURATED_QUEUE'
                                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                                : 'border-slate-800 bg-slate-900/70 text-slate-500';
                          const statusTxt =
                            tgt.radarChannelState === 'LOCKED'
                              ? `K${tgt.radarChannelSlot}`
                              : tgt.radarChannelState === 'SATURATED_QUEUE'
                                ? 'CHỜ'
                                : 'MÙ';
                          return (
                            <div
                              key={tgt.id}
                              className={`flex items-center justify-between px-1.5 py-0.5 rounded border ${badgeCls}`}
                            >
                              <span>{tgt.id.replace('SWM-', '#')}</span>
                              <strong>{statusTxt}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* UAV Orbit Controls for LOS / Cone Testing */}
            <div className="pt-2.5 border-t border-slate-800 space-y-3">
              <div className="text-[11px] font-semibold text-slate-200">Quỹ đạo mục tiêu UAV</div>
              <SliderField
                label="Cự ly bay ngang"
                valueText={`${aesaRadar.uavOrbitDistanceM} m`}
                min={80}
                max={1600}
                step={20}
                value={aesaRadar.uavOrbitDistanceM}
                accent="emerald"
                onChange={(v) => onChangeAESARadar({ uavOrbitDistanceM: v })}
              />
              <SliderField
                label="Độ cao bay"
                valueText={`${aesaRadar.uavAltitudeM} m`}
                min={25}
                max={1000}
                step={10}
                value={aesaRadar.uavAltitudeM}
                accent="emerald"
                onChange={(v) => onChangeAESARadar({ uavAltitudeM: v })}
              />
            </div>
          </>
        )}

        {subsystem === 'eo-ir' && (
          <>
            {/* EO/IR AI Target Recognition Module */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                  <ScanEye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Nhận dạng UAV bằng AI
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eoIr.aiClassifierEnabled}
                  onClick={() => onChangeEOIR({ aiClassifierEnabled: !eoIr.aiClassifierEnabled })}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    eoIr.aiClassifierEnabled
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {eoIr.aiClassifierEnabled ? 'AI ON' : 'AI OFF'}
                </button>
              </div>

              {/* Target Airframe Selector */}
              <div className="space-y-1">
                <div className="text-[10px] font-medium text-slate-400">
                  Mục tiêu UAV mô phỏng (3D & Quang-Nhiệt)
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                  {(
                    [
                      { id: 'dji_mini', label: 'DJI Mini Series' },
                      { id: 'dji_matrice', label: 'DJI Matrice' },
                      { id: 'fixed_wing', label: 'Fixed-Wing' },
                      { id: 'quadcopter', label: 'Quadcopter FPV' },
                      { id: 'hexacopter', label: 'Hexacopter 6-Rotor' },
                    ] as { id: UAVTargetType; label: string }[]
                  ).map((uav, idx) => (
                    <button
                      key={uav.id}
                      type="button"
                      onClick={() => onChangeEOIR({ targetUavType: uav.id })}
                      className={`py-1.5 px-1.5 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        idx === 4 ? 'col-span-2' : ''
                      } ${
                        eoIr.targetUavType === uav.id
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/50'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {uav.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live AI Classification Output Card */}
              {eoIr.aiClassifierEnabled && (
                <div className="rounded-md border border-slate-800 bg-slate-950/80 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
                    <span className="font-bold text-emerald-300 truncate">
                      {telemetry?.eoIr.aiDetectedClass ?? 'SCANNING...'}
                    </span>
                    <span className="text-slate-200 font-semibold shrink-0">
                      {telemetry && telemetry.eoIr.aiConfidencePct > 0
                        ? `${telemetry.eoIr.aiConfidencePct.toFixed(1)}%`
                        : '--'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                    <span className="truncate">
                      {telemetry?.eoIr.aiCategory ?? UAV_TARGET_SPECS[eoIr.targetUavType].category}
                    </span>
                    <span className="shrink-0">
                      {UAV_TARGET_SPECS[eoIr.targetUavType].wingspanM.toFixed(2)}m ·{' '}
                      {UAV_TARGET_SPECS[eoIr.targetUavType].thermalTempC}°C
                    </span>
                  </div>
                  {telemetry && telemetry.eoIr.aiTopCandidates.length > 0 && (
                    <div className="pt-1 border-t border-slate-800/80 space-y-1">
                      {telemetry.eoIr.aiTopCandidates.map((cand, idx) => (
                        <div key={cand.type} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums">
                            <span className={idx === 0 ? 'text-slate-200' : 'text-slate-400'}>
                              {cand.label}
                            </span>
                            <span className={idx === 0 ? 'text-emerald-300' : 'text-slate-500'}>
                              {cand.confidencePct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1 w-full rounded bg-slate-800 overflow-hidden">
                            <div
                              className={idx === 0 ? 'h-full bg-emerald-400' : 'h-full bg-slate-600'}
                              style={{ width: `${Math.min(100, cand.confidencePct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optical / Thermal Sensor Mode */}
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-medium text-slate-300">Kênh cảm biến Quang – Nhiệt</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'eo', label: 'EO Ngày' },
                    { id: 'ir_white_hot', label: 'IR Trắng' },
                    { id: 'ir_ironbow', label: 'IR Ironbow' },
                  ] as { id: EOIRSensorMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeEOIR({ sensorMode: mode.id })}
                    className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      eoIr.sensorMode === mode.id
                        ? mode.id === 'eo'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                          : 'bg-orange-500/20 text-orange-300 border border-orange-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optical Zoom -> Narrower FOV & Greater DRI Identification Range */}
            <div className="space-y-1.5">
              <SliderField
                label="Zoom quang học"
                valueText={`${eoIr.opticalZoom}x`}
                min={1}
                max={40}
                step={1}
                value={eoIr.opticalZoom}
                accent={eoIr.sensorMode === 'eo' ? 'cyan' : 'orange'}
                onChange={(v) => onChangeEOIR({ opticalZoom: v })}
              />
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                <span>
                  FOV:{' '}
                  <strong className="text-slate-200">
                    {(telemetry?.eoIr.horizontalFovDeg ?? 7.5).toFixed(1)}° ×{' '}
                    {(telemetry?.eoIr.verticalFovDeg ?? 4.2).toFixed(1)}°
                  </strong>
                </span>
                <span>
                  Tầm DRI ID:{' '}
                  <strong className="text-orange-300">
                    {Math.round(telemetry?.eoIr.maxIdentificationRangeM ?? 650)} m
                  </strong>
                </span>
              </div>
            </div>

            {/* Atmospheric Visibility */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Điều kiện khí quyển & ánh sáng</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'clear', label: 'Quang đãng' },
                    { id: 'fog', label: 'Sương mù' },
                    { id: 'night', label: 'Ban đêm' },
                  ] as { id: EOIRAtmosphere; label: string }[]
                ).map((atm) => (
                  <button
                    key={atm.id}
                    type="button"
                    onClick={() => onChangeEOIR({ atmosphere: atm.id })}
                    className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      eoIr.atmosphere === atm.id
                        ? 'bg-orange-500/20 text-orange-300 border border-orange-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {atm.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] leading-relaxed text-slate-400">
                Kênh nhiệt LWIR xuyên sương mù và tác chiến ban đêm vượt trội so với cảm biến EO thường.
              </p>
            </div>

            {/* Gimbal Auto-Track & Manual Slew */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                  <Crosshair className="w-3.5 h-3.5 text-orange-400" />
                  Auto-Track AI (Bám mục tiêu)
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eoIr.autoTrack}
                  onClick={() => onChangeEOIR({ autoTrack: !eoIr.autoTrack })}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    eoIr.autoTrack
                      ? 'bg-orange-500/25 text-orange-300 border border-orange-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {eoIr.autoTrack ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              {!eoIr.autoTrack && (
                <>
                  <SliderField
                    label="Góc phương vị Gimbal"
                    valueText={`${eoIr.manualAzimuthDeg}°`}
                    min={0}
                    max={360}
                    step={2}
                    value={eoIr.manualAzimuthDeg}
                    accent="orange"
                    onChange={(v) => onChangeEOIR({ manualAzimuthDeg: v })}
                  />
                  <SliderField
                    label="Góc ngẩng Gimbal"
                    valueText={`${eoIr.manualElevationDeg}°`}
                    min={0}
                    max={70}
                    step={1}
                    value={eoIr.manualElevationDeg}
                    accent="orange"
                    onChange={(v) => onChangeEOIR({ manualElevationDeg: v })}
                  />
                </>
              )}

              {/* Laser Rangefinder (LRF) */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-medium text-slate-300">
                  Đo xa Laser (LRF)
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eoIr.lrfEnabled}
                  onClick={() => onChangeEOIR({ lrfEnabled: !eoIr.lrfEnabled })}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    eoIr.lrfEnabled
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {eoIr.lrfEnabled ? 'BẬT' : 'TẮT'}
                </button>
              </div>
            </div>

            {/* UAV Trajectory */}
            <div className="pt-2.5 border-t border-slate-800 space-y-3">
              <div className="text-[11px] font-semibold text-slate-200">Quỹ đạo mục tiêu UAV</div>
              <SliderField
                label="Khoảng cách quỹ đạo"
                valueText={`${eoIr.uavOrbitDistanceM} m`}
                min={80}
                max={1600}
                step={20}
                value={eoIr.uavOrbitDistanceM}
                accent="orange"
                onChange={(v) => onChangeEOIR({ uavOrbitDistanceM: v })}
              />
              <SliderField
                label="Độ cao bay UAV"
                valueText={`${eoIr.uavAltitudeM} m`}
                min={20}
                max={1000}
                step={10}
                value={eoIr.uavAltitudeM}
                accent="orange"
                onChange={(v) => onChangeEOIR({ uavAltitudeM: v })}
              />
            </div>
          </>
        )}

        {subsystem === 'rf-jammer' && (
          <>
            {/* Quick UAV Flight Mode Toggle to test RF-Silent Resistance vs GNSS Vulnerability */}
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-700/80 bg-slate-950/75 px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                <Route className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>UAV bay tự hành (Im lặng RF)</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={rfSensor.uavFlightMode === 'autonomous_silent'}
                onClick={() =>
                  onChangeRFSensor({
                    uavFlightMode:
                      rfSensor.uavFlightMode === 'autonomous_silent'
                        ? 'rc_active'
                        : 'autonomous_silent',
                  })
                }
                className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                  rfSensor.uavFlightMode === 'autonomous_silent'
                    ? 'bg-rose-500/25 text-rose-200 border border-rose-500/50'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {rfSensor.uavFlightMode === 'autonomous_silent' ? 'BẬT' : 'TẮT'}
              </button>
            </div>

            {/* 3-Mode Electronic Countermeasure Switcher */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Phương thức chế áp điện tử</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-slate-950/85 border border-slate-800">
                {(
                  [
                    { id: 'jamming', label: 'Gây nhiễu RF' },
                    { id: 'gnss_spoofing', label: 'GNSS Spoof' },
                    { id: 'takeover', label: 'Takeover' },
                  ] as { id: CountermeasureMode; label: string }[]
                ).map((mode) => {
                  const active = cmMode === mode.id;
                  const activeClass =
                    mode.id === 'jamming'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                      : mode.id === 'gnss_spoofing'
                        ? 'bg-purple-500/20 text-purple-300 border-purple-500/50'
                        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50';
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onChangeRFJammer({ countermeasureMode: mode.id })}
                      className={`py-1.5 px-1 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? activeClass
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Master TX ON / OFF Switch */}
            <button
              type="button"
              onClick={() => onChangeRFJammer({ txEnabled: !rfJammer.txEnabled })}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                rfJammer.txEnabled
                  ? cmMode === 'gnss_spoofing'
                    ? 'bg-purple-600/25 border-purple-500 text-purple-200 shadow-lg shadow-purple-950/50'
                    : cmMode === 'takeover'
                      ? 'bg-cyan-600/25 border-cyan-400 text-cyan-100 shadow-lg shadow-cyan-950/50'
                      : 'bg-rose-600/25 border-rose-500 text-rose-200 shadow-lg shadow-rose-950/50'
                  : 'bg-slate-950/90 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2 text-xs tracking-wide">
                <Power
                  className={`w-4 h-4 ${
                    rfJammer.txEnabled
                      ? cmMode === 'gnss_spoofing'
                        ? 'text-purple-400'
                        : cmMode === 'takeover'
                          ? 'text-cyan-300'
                          : 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                />
                {cmMode === 'jamming' && 'PHÁT XẠ GÂY NHIỄU'}
                {cmMode === 'gnss_spoofing' && 'PHÁT TÍN HIỆU SPOOFING'}
                {cmMode === 'takeover' && 'KÍCH HOẠT TAKEOVER'}
              </span>
              <span
                className={`font-mono text-xs px-2 py-0.5 rounded ${
                  rfJammer.txEnabled
                    ? cmMode === 'gnss_spoofing'
                      ? 'bg-purple-500 text-white'
                      : cmMode === 'takeover'
                        ? 'bg-cyan-500 text-slate-950 font-bold'
                        : 'bg-rose-500 text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {rfJammer.txEnabled ? 'TX ON' : 'TX OFF'}
              </span>
            </button>

            {/* Jammer / Emitter Antenna Type */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Loại ăng-ten phát xạ</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeRFJammer({ antennaType: 'omni' })}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfJammer.antennaType === 'omni'
                      ? cmMode === 'gnss_spoofing'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/50'
                        : cmMode === 'takeover'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Đẳng hướng 360°
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRFJammer({ antennaType: 'directional' })}
                  className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rfJammer.antennaType === 'directional'
                      ? cmMode === 'gnss_spoofing'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/50'
                        : cmMode === 'takeover'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Định hướng (Gun)
                </button>
              </div>
            </div>

            {rfJammer.antennaType === 'directional' && (
              <div className="space-y-2.5 p-2.5 rounded-md bg-slate-950/60 border border-slate-800/80">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                    <Crosshair
                      className={`w-3.5 h-3.5 ${
                        cmMode === 'gnss_spoofing'
                          ? 'text-purple-400'
                          : cmMode === 'takeover'
                            ? 'text-cyan-400'
                            : 'text-amber-400'
                      }`}
                    />
                    Auto-Track (Tự động bám UAV)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rfJammer.autoTrack}
                    onClick={() => onChangeRFJammer({ autoTrack: !rfJammer.autoTrack })}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                      rfJammer.autoTrack
                        ? cmMode === 'gnss_spoofing'
                          ? 'bg-purple-500/25 text-purple-300 border border-purple-500/50'
                          : cmMode === 'takeover'
                            ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/50'
                            : 'bg-amber-500/25 text-amber-300 border border-amber-500/50'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {rfJammer.autoTrack ? 'BẬT' : 'TẮT'}
                  </button>
                </div>

                <SliderField
                  label="Góc mở chùm sóng (Beamwidth)"
                  valueText={`${rfJammer.beamwidthDeg}° (±${Math.round(rfJammer.beamwidthDeg / 2)}°)`}
                  min={16}
                  max={90}
                  step={2}
                  value={rfJammer.beamwidthDeg}
                  accent={
                    cmMode === 'gnss_spoofing'
                      ? 'purple'
                      : cmMode === 'takeover'
                        ? 'cyan'
                        : 'amber'
                  }
                  onChange={(v) => onChangeRFJammer({ beamwidthDeg: v })}
                />

                <SliderField
                  label="Góc ngẩng nòng (Elevation)"
                  valueText={
                    rfJammer.autoTrack
                      ? `Auto ${Math.round(telemetry?.rfJammer.aimElevationDeg ?? rfJammer.manualElevationDeg)}°`
                      : `${rfJammer.manualElevationDeg}°`
                  }
                  min={-5}
                  max={75}
                  step={1}
                  value={
                    rfJammer.autoTrack
                      ? Math.max(
                          -5,
                          Math.min(
                            75,
                            Math.round(telemetry?.rfJammer.aimElevationDeg ?? rfJammer.manualElevationDeg)
                          )
                        )
                      : rfJammer.manualElevationDeg
                  }
                  accent={
                    cmMode === 'gnss_spoofing'
                      ? 'purple'
                      : cmMode === 'takeover'
                        ? 'cyan'
                        : 'amber'
                  }
                  onChange={(v) =>
                    onChangeRFJammer({
                      autoTrack: false,
                      manualElevationDeg: v,
                      ...(rfJammer.autoTrack
                        ? {
                            manualAzimuthDeg: Math.round(
                              telemetry?.rfJammer.aimAzimuthDeg ?? rfJammer.manualAzimuthDeg
                            ),
                          }
                        : {}),
                    })
                  }
                />

                {!rfJammer.autoTrack && (
                  <SliderField
                    label="Góc quay nòng thủ công"
                    valueText={`${rfJammer.manualAzimuthDeg}°`}
                    min={0}
                    max={360}
                    step={5}
                    value={rfJammer.manualAzimuthDeg}
                    accent={
                      cmMode === 'gnss_spoofing'
                        ? 'purple'
                        : cmMode === 'takeover'
                          ? 'cyan'
                          : 'amber'
                    }
                    onChange={(v) => onChangeRFJammer({ manualAzimuthDeg: v })}
                  />
                )}

                <p className="text-[10px] leading-relaxed text-slate-400">
                  Thu hẹp góc mở giúp tập trung búp sóng (tăng EIRP & cự ly); mở rộng để bao phủ nhiều UAV cùng lúc. Kéo góc ngẩng sẽ tự chuyển sang chỉnh tay.
                </p>
              </div>
            )}

            {/* Mode 1: RF Jamming Controls */}
            {cmMode === 'jamming' && (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Dải tần chế áp</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <BandToggle
                      label="RC 2.4 GHz"
                      active={rfJammer.bandRC24}
                      onClick={() => onChangeRFJammer({ bandRC24: !rfJammer.bandRC24 })}
                    />
                    <BandToggle
                      label="RC 5.8 GHz"
                      active={rfJammer.bandRC58}
                      onClick={() => onChangeRFJammer({ bandRC58: !rfJammer.bandRC58 })}
                    />
                    <BandToggle
                      label="GNSS 1.575"
                      active={rfJammer.bandGNSS}
                      onClick={() => onChangeRFJammer({ bandGNSS: !rfJammer.bandGNSS })}
                    />
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-400">
                    Chỉ RC → RTH · RC + GNSS → Hạ cánh cưỡng bức · Chỉ GNSS → Trôi dạt ATTI.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Chế độ sóng gây nhiễu</div>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                    {(
                      [
                        { id: 'barrage', label: 'Barrage' },
                        { id: 'sweeping', label: 'Sweeping' },
                        { id: 'smart_hopping', label: 'Smart Hop' },
                      ] as { id: JammerWaveform; label: string }[]
                    ).map((wf) => (
                      <button
                        key={wf.id}
                        type="button"
                        onClick={() => onChangeRFJammer({ waveform: wf.id })}
                        className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          rfJammer.waveform === wf.id
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {wf.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <SliderField
                    label="Công suất phát gây nhiễu"
                    valueText={`${rfJammer.txPowerW} W`}
                    min={10}
                    max={500}
                    step={10}
                    value={rfJammer.txPowerW}
                    accent="amber"
                    onChange={(v) => onChangeRFJammer({ txPowerW: v })}
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                    <span>
                      EIRP:{' '}
                      <strong className="text-slate-200">
                        {(() => {
                          const m = getRFJammerMetrics(rfJammer);
                          return `${(m.jammerPowerDbm + m.antennaPeakGainDbi).toFixed(1)} dBm (${m.antennaPeakGainDbi.toFixed(1)} dBi)`;
                        })()}
                      </strong>
                    </span>
                    <span>
                      Tầm búp sóng:{' '}
                      <strong className="text-amber-300">
                        {Math.round(telemetry?.rfJammer.effectiveRangeM ?? 1470)} m
                      </strong>
                    </span>
                  </div>
                </div>

                <SliderField
                  label="Khoảng cách Pilot – UAV"
                  valueText={`${rfJammer.pilotDistanceM} m`}
                  min={150}
                  max={900}
                  step={25}
                  value={rfJammer.pilotDistanceM}
                  accent="amber"
                  onChange={(v) => onChangeRFJammer({ pilotDistanceM: v })}
                />
              </>
            )}

            {/* Mode 2: GNSS Spoofing Controls */}
            {cmMode === 'gnss_spoofing' && (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Kịch bản giả mạo GNSS L1</div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                    {(
                      [
                        { id: 'safe_zone', label: 'Dẫn về Vùng H' },
                        { id: 'geofence_push', label: 'Đẩy khỏi vùng cấm' },
                      ] as { id: SpoofingScenario; label: string }[]
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => onChangeRFJammer({ spoofScenario: sc.id })}
                        className={`py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          rfJammer.spoofScenario === sc.id
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <SliderField
                    label="Độ lấn át vệ tinh (Overpower)"
                    valueText={`+${rfJammer.spoofPowerAdvantageDb} dB`}
                    min={3}
                    max={25}
                    step={1}
                    value={rfJammer.spoofPowerAdvantageDb}
                    accent="purple"
                    onChange={(v) => onChangeRFJammer({ spoofPowerAdvantageDb: v })}
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                    <span>
                      Biên tại UAV:{' '}
                      <strong
                        className={
                          (telemetry?.rfJammer.spoofMarginDb ?? 0) >= 3
                            ? 'text-purple-300'
                            : 'text-slate-300'
                        }
                      >
                        {(telemetry?.rfJammer.spoofMarginDb ?? 0) >= 0 ? '+' : ''}
                        {(telemetry?.rfJammer.spoofMarginDb ?? 0).toFixed(1)} dB
                      </strong>
                    </span>
                    <span>
                      Tầm hiệu quả:{' '}
                      <strong className="text-purple-300">
                        {Math.round(telemetry?.rfJammer.effectiveRangeM ?? 650)} m
                      </strong>
                    </span>
                  </div>
                </div>

                {rfJammer.spoofScenario === 'safe_zone' && (
                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <div className="text-[11px] font-semibold text-emerald-300">
                      Tọa độ bãi đáp an toàn (Vùng H)
                    </div>
                    <SliderField
                      label="Góc phương vị Vùng H"
                      valueText={`${rfJammer.safeZoneAzimuthDeg}°`}
                      min={0}
                      max={360}
                      step={5}
                      value={rfJammer.safeZoneAzimuthDeg}
                      accent="purple"
                      onChange={(v) => onChangeRFJammer({ safeZoneAzimuthDeg: v })}
                    />
                    <SliderField
                      label="Cự ly bãi đáp an toàn"
                      valueText={`${rfJammer.safeZoneDistanceM} m`}
                      min={150}
                      max={650}
                      step={10}
                      value={rfJammer.safeZoneDistanceM}
                      accent="purple"
                      onChange={(v) => onChangeRFJammer({ safeZoneDistanceM: v })}
                    />
                  </div>
                )}

                {rfJammer.spoofScenario === 'geofence_push' && (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-purple-300">
                        <Compass className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        Hướng đẩy địa lý (La bàn Trái Đất)
                      </span>
                      <span className="font-mono text-[10px] text-purple-200 font-semibold">
                        {CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection].label}
                      </span>
                    </div>

                    {/* Tactical 4-Way Earth Compass Rose */}
                    <div className="grid grid-cols-3 gap-1.5 p-2 rounded-md bg-slate-950/85 border border-slate-800">
                      <div />
                      <button
                        type="button"
                        onClick={() => onChangeRFJammer({ spoofPushDirection: 'N' })}
                        className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          rfJammer.spoofPushDirection === 'N'
                            ? 'bg-purple-500/25 text-purple-200 border-purple-400/70'
                            : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-100'
                        }`}
                      >
                        ↑ Bắc (N)
                      </button>
                      <div />

                      <button
                        type="button"
                        onClick={() => onChangeRFJammer({ spoofPushDirection: 'W' })}
                        className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          rfJammer.spoofPushDirection === 'W'
                            ? 'bg-purple-500/25 text-purple-200 border-purple-400/70'
                            : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-100'
                        }`}
                      >
                        ← Tây (W)
                      </button>
                      <div className="flex items-center justify-center rounded bg-slate-900/60 border border-slate-800/80 text-[9.5px] font-mono text-slate-400">
                        {CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection].azimuthDeg
                          .toString()
                          .padStart(3, '0')}
                        °
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeRFJammer({ spoofPushDirection: 'E' })}
                        className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          rfJammer.spoofPushDirection === 'E'
                            ? 'bg-purple-500/25 text-purple-200 border-purple-400/70'
                            : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-100'
                        }`}
                      >
                        Đông (E) →
                      </button>

                      <div />
                      <button
                        type="button"
                        onClick={() => onChangeRFJammer({ spoofPushDirection: 'S' })}
                        className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          rfJammer.spoofPushDirection === 'S'
                            ? 'bg-purple-500/25 text-purple-200 border-purple-400/70'
                            : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-100'
                        }`}
                      >
                        ↓ Nam (S)
                      </button>
                      <div />
                    </div>

                    <p className="text-[10px] leading-relaxed text-slate-400">
                      Khi bật phát Spoofing, hệ thống bơm tọa độ GPS giả lệch ngược chiều để bộ điều khiển bay tự động lái UAV rút về hướng{' '}
                      <strong className="text-purple-300">
                        {CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection].label}
                      </strong>
                      .
                    </p>
                  </div>
                )}

                <p className="text-[10px] leading-relaxed text-slate-400">
                  Phát tín hiệu giả mạo mã GPS L1 C/A mạnh hơn tín hiệu vệ tinh thật (-130 dBm) để kéo lệch vòng khóa pha (PLL) và lái UAV khỏi quỹ đạo.
                </p>
              </>
            )}

            {/* Mode 3: Cyber Protocol Takeover Controls */}
            {cmMode === 'takeover' && (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Giao thức khai thác (SDR)</div>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                    {(
                      [
                        { id: 'ocusync', label: 'OcuSync' },
                        { id: 'mavlink', label: 'MAVLink' },
                        { id: 'wifi_rc', label: 'Wi-Fi RC' },
                      ] as { id: RFJammerParams['takeoverProtocol']; label: string }[]
                    ).map((proto) => (
                      <button
                        key={proto.id}
                        type="button"
                        onClick={() => onChangeRFJammer({ takeoverProtocol: proto.id })}
                        className={`py-1.5 px-1 rounded font-mono text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          rfJammer.takeoverProtocol === proto.id
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {proto.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Takeover Handshake Status */}
                <div className="rounded-md border border-slate-800 bg-slate-950/75 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                    <span className="text-slate-400">
                      ID: <strong className="text-slate-200">{telemetry?.rfJammer.capturedTargetId ?? '---'}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        telemetry?.rfJammer.takeoverPhase === 'HIJACKED'
                          ? 'text-cyan-300'
                          : telemetry?.rfJammer.takeoverPhase === 'INJECTING'
                            ? 'text-amber-300'
                            : telemetry?.rfJammer.takeoverPhase === 'BLOCKED'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                      }`}
                    >
                      {telemetry?.rfJammer.takeoverPhase ?? 'IDLE'}{' '}
                      {Math.round(telemetry?.rfJammer.takeoverProgressPct ?? 0)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        telemetry?.rfJammer.takeoverPhase === 'HIJACKED'
                          ? 'bg-cyan-400'
                          : telemetry?.rfJammer.takeoverPhase === 'BLOCKED'
                            ? 'bg-rose-500'
                            : 'bg-amber-400'
                      }`}
                      style={{ width: `${Math.min(100, telemetry?.rfJammer.takeoverProgressPct ?? 0)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <SliderField
                    label="Công suất phát SDR"
                    valueText={`${rfJammer.txPowerW} W`}
                    min={10}
                    max={500}
                    step={10}
                    value={rfJammer.txPowerW}
                    accent="cyan"
                    onChange={(v) => onChangeRFJammer({ txPowerW: v })}
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                    <span>
                      Ăng-ten:{' '}
                      <strong className="text-slate-200">
                        {rfJammer.antennaType === 'directional' ? '+14 dBi' : '+4 dBi'}
                      </strong>
                    </span>
                    <span>
                      Tầm búp sóng:{' '}
                      <strong className="text-cyan-300">
                        {Math.round(telemetry?.rfJammer.effectiveRangeM ?? 1020)} m
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Post-Hijack Command */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Lệnh điều khiển sau chiếm quyền</div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                    {(
                      [
                        { id: 'hover', label: 'Treo tại chỗ' },
                        { id: 'escort_safe_zone', label: 'Áp giải về H' },
                        { id: 'manual_steer', label: 'Lái thủ công' },
                      ] as { id: TakeoverCommand; label: string }[]
                    ).map((cmd) => (
                      <button
                        key={cmd.id}
                        type="button"
                        onClick={() => onChangeRFJammer({ takeoverCommand: cmd.id })}
                        className={`py-1.5 px-1 rounded text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          rfJammer.takeoverCommand === cmd.id
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {cmd.label}
                      </button>
                    ))}
                  </div>
                </div>

                {rfJammer.takeoverCommand === 'escort_safe_zone' && (
                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <div className="text-[11px] font-semibold text-emerald-300">
                      Tọa độ bãi đáp thu hồi (Vùng H)
                    </div>
                    <SliderField
                      label="Góc phương vị Vùng H"
                      valueText={`${rfJammer.safeZoneAzimuthDeg}°`}
                      min={0}
                      max={360}
                      step={5}
                      value={rfJammer.safeZoneAzimuthDeg}
                      accent="cyan"
                      onChange={(v) => onChangeRFJammer({ safeZoneAzimuthDeg: v })}
                    />
                    <SliderField
                      label="Cự ly bãi đáp an toàn"
                      valueText={`${rfJammer.safeZoneDistanceM} m`}
                      min={150}
                      max={650}
                      step={10}
                      value={rfJammer.safeZoneDistanceM}
                      accent="cyan"
                      onChange={(v) => onChangeRFJammer({ safeZoneDistanceM: v })}
                    />
                  </div>
                )}

                {rfJammer.takeoverCommand === 'manual_steer' && (
                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <div className="text-[11px] font-semibold text-cyan-300">
                      Lái UAV thủ công từ trạm chỉ huy
                    </div>
                    <SliderField
                      label="Góc phương vị chỉ huy"
                      valueText={`${rfJammer.takeoverManualAzDeg}°`}
                      min={0}
                      max={360}
                      step={5}
                      value={rfJammer.takeoverManualAzDeg}
                      accent="cyan"
                      onChange={(v) => onChangeRFJammer({ takeoverManualAzDeg: v })}
                    />
                    <SliderField
                      label="Cự ly mục tiêu"
                      valueText={`${rfJammer.takeoverManualDistM} m`}
                      min={80}
                      max={700}
                      step={10}
                      value={rfJammer.takeoverManualDistM}
                      accent="cyan"
                      onChange={(v) => onChangeRFJammer({ takeoverManualDistM: v })}
                    />
                    <SliderField
                      label="Độ cao chỉ huy"
                      valueText={`${rfJammer.takeoverManualAltM} m`}
                      min={15}
                      max={1000}
                      step={10}
                      value={rfJammer.takeoverManualAltM}
                      accent="cyan"
                      onChange={(v) => onChangeRFJammer({ takeoverManualAltM: v })}
                    />
                  </div>
                )}
              </>
            )}

            {/* Swarm Multi-Target EW Engagement & Suppression Scoreboard */}
            <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Chế áp Bầy đàn UAV ({swarm.count} chiếc)</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={swarm.enabled}
                  onClick={() => onChangeSwarm({ enabled: !swarm.enabled })}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    swarm.enabled
                      ? 'bg-rose-500/25 text-rose-200 border border-rose-500/60'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {swarm.enabled ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              {swarm.enabled && (
                <div className="rounded-md border border-amber-500/30 bg-slate-950/75 p-2.5 space-y-2.5">
                  <SliderField
                    label="Số lượng UAV bầy đàn"
                    valueText={`${swarm.count} chiếc`}
                    min={4}
                    max={12}
                    step={1}
                    value={swarm.count}
                    accent="amber"
                    onChange={(v) => onChangeSwarm({ count: v })}
                  />

                  <div className="grid grid-cols-3 gap-1 p-1 rounded bg-slate-900/90 border border-slate-800">
                    {(
                      [
                        { id: 'converging_wave', label: 'Vây ép 360°' },
                        { id: 'pincer_flank', label: 'Gọng kìm' },
                        { id: 'saturated_corridor', label: 'Mũi tên' },
                      ] as { id: SwarmFormation; label: string }[]
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        type="button"
                        onClick={() => onChangeSwarm({ formation: fm.id })}
                        className={`py-1 px-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          swarm.formation === fm.id
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {fm.label}
                      </button>
                    ))}
                  </div>

                  {rfJammer.antennaType === 'directional' && (
                    <div className="space-y-1">
                      <div className="text-[10.5px] font-medium text-slate-300">
                        Chiến thuật bám chùm Gun định hướng
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded bg-slate-900/90 border border-slate-800">
                        {(
                          [
                            { id: 'priority_threat', label: 'Ưu tiên gần nhất' },
                            { id: 'time_share_slew', label: 'Quét chuyển kênh' },
                          ] as { id: SwarmJammerPolicy; label: string }[]
                        ).map((pol) => (
                          <button
                            key={pol.id}
                            type="button"
                            onClick={() => onChangeSwarm({ jammerSwarmPolicy: pol.id })}
                            className={`py-1 px-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              swarm.jammerSwarmPolicy === pol.id
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {pol.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {telemetry && (
                    <div className="pt-1.5 border-t border-slate-800/90 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                        <span className="text-slate-300">
                          VÔ HIỆU:{' '}
                          <strong className="text-emerald-300">
                            {telemetry.swarm.suppressedCount}/{telemetry.swarm.totalCount}
                          </strong>
                        </span>
                        <span className="text-slate-300">
                          LỌT LƯỚI:{' '}
                          <strong
                            className={
                              telemetry.swarm.unsuppressedThreatCount > 0
                                ? 'text-rose-400'
                                : 'text-emerald-300'
                            }
                          >
                            {telemetry.swarm.unsuppressedThreatCount}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1 font-mono text-[9.5px] tabular-nums">
                        {telemetry.swarm.targets.map((tgt) => {
                          const fs = tgt.failSafeState;
                          const badgeCls =
                            fs === 'TAKEOVER_CONTROL'
                              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                              : fs === 'SPOOFED_REDIRECT' || fs === 'SPOOFED_PUSHBACK'
                                ? 'border-purple-500/50 bg-purple-500/15 text-purple-200'
                                : fs === 'FORCED_LANDING'
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                                  : fs === 'RTH' || fs === 'ATTI'
                                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                                    : 'border-rose-500/35 bg-rose-950/25 text-rose-300';
                          const fsShort =
                            fs === 'TAKEOVER_CONTROL'
                              ? 'TKO'
                              : fs === 'SPOOFED_REDIRECT' || fs === 'SPOOFED_PUSHBACK'
                                ? 'SPF'
                                : fs === 'FORCED_LANDING'
                                  ? 'LND'
                                  : fs === 'RTH'
                                    ? 'RTH'
                                    : fs === 'ATTI'
                                      ? 'ATTI'
                                      : 'BAY';
                          return (
                            <div
                              key={tgt.id}
                              className={`flex items-center justify-between px-1.5 py-0.5 rounded border ${badgeCls}`}
                            >
                              <span>{tgt.id.replace('SWM-', '#')}</span>
                              <strong>{fsShort}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Reset UAV Trajectory Action */}
            <div className="pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onResetUAV}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                <span>Reset UAV về quỹ đạo ban đầu</span>
              </button>
            </div>
          </>
        )}

        {subsystem === 'sensor-fusion' && (
          <>
            {/* Quick UAV Flight Mode Toggle inside Sensor Fusion to demonstrate Automatic AESA/EOIR Fallback */}
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-700/80 bg-slate-950/75 px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                <Route className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>UAV bay tự hành (Im lặng RF)</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={rfSensor.uavFlightMode === 'autonomous_silent'}
                onClick={() =>
                  onChangeRFSensor({
                    uavFlightMode:
                      rfSensor.uavFlightMode === 'autonomous_silent'
                        ? 'rc_active'
                        : 'autonomous_silent',
                  })
                }
                className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                  rfSensor.uavFlightMode === 'autonomous_silent'
                    ? 'bg-rose-500/25 text-rose-200 border border-rose-500/50'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {rfSensor.uavFlightMode === 'autonomous_silent' ? 'BẬT' : 'TẮT'}
              </button>
            </div>

            {/* Master Slew-to-Cue Switch */}
            <div className="rounded-md border border-sky-500/35 bg-sky-950/25 p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sky-200 font-semibold text-[11px]">
                  <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Chế độ Slew-to-Cue tự động</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sensorFusion.slewToCueEnabled}
                  onClick={() =>
                    onChangeSensorFusion({ slewToCueEnabled: !sensorFusion.slewToCueEnabled })
                  }
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    sensorFusion.slewToCueEnabled
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/60'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {sensorFusion.slewToCueEnabled ? 'BẬT' : 'TẮT'}
                </button>
              </div>
              <p className="text-[10px] text-slate-300/90 leading-relaxed">
                Tự động hợp nhất tọa độ phát hiện từ Cảm biến RF / Radar AESA để xoay trục Camera EO/IR bám bắt và định danh AI mục tiêu.
              </p>
            </div>

            {/* Active Sensors Participating in Fusion */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Cảm biến tham gia hợp nhất</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeSensorFusion({ enableRF: !sensorFusion.enableRF })}
                  className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    sensorFusion.enableRF
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                      : 'text-slate-500 hover:text-slate-300 border border-transparent'
                  }`}
                >
                  RF / RID
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSensorFusion({ enableRadar: !sensorFusion.enableRadar })}
                  className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    sensorFusion.enableRadar
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                      : 'text-slate-500 hover:text-slate-300 border border-transparent'
                  }`}
                >
                  Radar AESA
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSensorFusion({ enableEOIR: !sensorFusion.enableEOIR })}
                  className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    sensorFusion.enableEOIR
                      ? 'bg-orange-500/20 text-orange-300 border border-orange-500/50'
                      : 'text-slate-500 hover:text-slate-300 border border-transparent'
                  }`}
                >
                  EO/IR AI
                </button>
              </div>
            </div>

            {/* Cue Priority Source */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">Nguồn chỉ thị mục tiêu (Cue Priority)</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'auto', label: 'Hợp nhất' },
                    { id: 'radar_first', label: 'Ưu tiên Radar' },
                    { id: 'rf_first', label: 'Ưu tiên RF' },
                  ] as { id: CuePrioritySource; label: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeSensorFusion({ cuePriority: p.id })}
                    className={`py-1.5 px-1 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      sensorFusion.cuePriority === p.id
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Auto Optical Zoom & 3D Volumes Toggles */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Tự động Zoom EO/IR theo cự ly Cue</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sensorFusion.autoOpticalZoom}
                  onClick={() =>
                    onChangeSensorFusion({ autoOpticalZoom: !sensorFusion.autoOpticalZoom })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    sensorFusion.autoOpticalZoom
                      ? 'bg-orange-500/20 text-orange-300 border border-orange-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {sensorFusion.autoOpticalZoom ? 'BẬT' : 'TẮT'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Hiển thị đồng thời vùng phủ 3D</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sensorFusion.showCoverageVolumes}
                  onClick={() =>
                    onChangeSensorFusion({
                      showCoverageVolumes: !sensorFusion.showCoverageVolumes,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                    sensorFusion.showCoverageVolumes
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {sensorFusion.showCoverageVolumes ? 'HIỆN' : 'ẨN'}
                </button>
              </div>
            </div>

            {/* Live Fused Track Readout Card */}
            {telemetry && (
              <div className="rounded-md border border-slate-700/80 bg-slate-950/75 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-slate-400">
                    QUỸ ĐẠO HỢP NHẤT:{' '}
                    <strong className="text-sky-300">{telemetry.sensorFusion.trackId}</strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      telemetry.sensorFusion.phase === 'FUSED_CONFIRMED'
                        ? 'text-emerald-300'
                        : telemetry.sensorFusion.phase === 'OPTICAL_LOCK'
                          ? 'text-sky-300'
                          : telemetry.sensorFusion.phase === 'SLEWING'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                    }`}
                  >
                    {telemetry.sensorFusion.phase === 'FUSED_CONFIRMED'
                      ? 'ĐÃ XÁC MINH ĐA CẢM BIẾN'
                      : telemetry.sensorFusion.phase === 'OPTICAL_LOCK'
                        ? 'KHÓA QUANG HỌC'
                        : telemetry.sensorFusion.phase === 'SLEWING'
                          ? 'ĐANG XOAY SLEW-TO-CUE'
                          : telemetry.sensorFusion.phase === 'CUE_ACQUIRED'
                            ? 'ĐÃ CÓ CHỈ THỊ CUE'
                            : 'ĐANG TRINH SÁT'}
                  </span>
                </div>

                {/* Sensor Contribution Matrix */}
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                  <div
                    className={`py-1 rounded border ${
                      telemetry.sensorFusion.contributingSensors.rf
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                        : telemetry.sensorFusion.autonomousSilent
                          ? 'border-rose-500/40 bg-rose-950/30 text-rose-300'
                          : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    {telemetry.sensorFusion.autonomousSilent
                      ? 'RF / RID MÙ'
                      : `RF ${telemetry.sensorFusion.contributingSensors.remoteId ? '+RID' : 'DF'}`}
                  </div>
                  <div
                    className={`py-1 rounded border ${
                      telemetry.sensorFusion.contributingSensors.radar
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    AESA
                  </div>
                  <div
                    className={`py-1 rounded border ${
                      telemetry.sensorFusion.contributingSensors.eoir
                        ? 'border-orange-500/50 bg-orange-500/15 text-orange-200'
                        : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    EO/IR {telemetry.sensorFusion.effectiveZoom}x
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums text-slate-300 pt-1 border-t border-slate-800/80">
                  <div>
                    Độ tin cậy:{' '}
                    <strong className="text-emerald-300">
                      {telemetry.sensorFusion.fusedConfidencePct.toFixed(1)}%
                    </strong>
                  </div>
                  <div>
                    Sai số CEP:{' '}
                    <strong className="text-sky-300">
                      ±{telemetry.sensorFusion.cepErrorM.toFixed(1)} m
                    </strong>
                  </div>
                  <div>
                    Lệch trục Δθ:{' '}
                    <strong className="text-amber-300">
                      {telemetry.sensorFusion.slewErrorDeg.toFixed(1)}°
                    </strong>
                  </div>
                  <div>
                    Nguồn Cue:{' '}
                    <strong className="text-cyan-300">
                      {telemetry.sensorFusion.cueSource === 'FUSED_RF_RADAR'
                        ? 'RF+AESA'
                        : telemetry.sensorFusion.cueSource === 'AESA_RADAR'
                          ? 'AESA'
                          : telemetry.sensorFusion.cueSource === 'RF_REMOTE_ID'
                            ? 'Remote ID'
                            : telemetry.sensorFusion.cueSource === 'RF_DF'
                              ? 'RF DF'
                              : '--'}
                    </strong>
                  </div>
                </div>

                <div className="text-[10px] font-mono text-slate-300 pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <span className="truncate">
                    Phân loại:{' '}
                    <strong className="text-orange-300">
                      {telemetry.sensorFusion.aiClassification}
                    </strong>
                  </span>
                  {telemetry.sensorFusion.pilotGeolocated && (
                    <span className="text-emerald-300 shrink-0">Pilot OK</span>
                  )}
                </div>
              </div>
            )}

            {/* Quick Radar 360° Mode Mirror inside Fusion for easy testing */}
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-medium text-slate-300">Chế độ Radar AESA trong hợp nhất</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { id: 'rotating-360', label: 'Radar quay 360°' },
                    { id: 'quad-360', label: '4 Mặt ghép 360°' },
                    { id: 'tri-360', label: '3 Mặt ghép 360°' },
                    { id: 'single-120', label: `1 Mặt tĩnh (${aesaRadar.sectorSpanDeg}°)` },
                  ] as { id: AESAArrayConfig; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeAESARadar({ arrayConfig: opt.id })}
                    className={`py-1 px-1.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      aesaRadar.arrayConfig === opt.id
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* UAV Trajectory Controls (up to 1000 m altitude) */}
            <div className="pt-2.5 border-t border-slate-800 space-y-3">
              <div className="text-[11px] font-semibold text-slate-200">Quỹ đạo mục tiêu UAV</div>
              <SliderField
                label="Khoảng cách quỹ đạo"
                valueText={`${sensorFusion.uavOrbitDistanceM} m`}
                min={80}
                max={1600}
                step={20}
                value={sensorFusion.uavOrbitDistanceM}
                onChange={(v) => onChangeSensorFusion({ uavOrbitDistanceM: v })}
              />
              <SliderField
                label="Độ cao bay UAV"
                valueText={`${sensorFusion.uavAltitudeM} m`}
                min={20}
                max={1000}
                step={10}
                value={sensorFusion.uavAltitudeM}
                onChange={(v) => onChangeSensorFusion({ uavAltitudeM: v })}
              />
              <button
                type="button"
                onClick={onResetUAV}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                <span>Reset UAV về quỹ đạo ban đầu</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};

interface SliderFieldProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  accent?: 'cyan' | 'emerald' | 'amber' | 'purple' | 'orange';
  onChange: (value: number) => void;
}

const SliderField: React.FC<SliderFieldProps> = ({
  label,
  valueText,
  min,
  max,
  step,
  value,
  accent = 'cyan',
  onChange,
}) => {
  const accentClass =
    accent === 'emerald'
      ? 'accent-emerald'
      : accent === 'amber'
        ? 'accent-amber'
        : accent === 'purple'
          ? 'accent-purple'
          : accent === 'orange'
            ? 'accent-orange'
            : '';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="font-mono tabular-nums text-slate-100 font-semibold whitespace-nowrap">
          {valueText}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`tactical-slider ${accentClass}`}
      />
    </div>
  );
};

interface BandToggleProps {
  label: string;
  active: boolean;
  onClick: () => void;
}

const BandToggle: React.FC<BandToggleProps> = ({ label, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`py-1.5 px-1.5 rounded text-[11px] font-mono tabular-nums font-medium border transition-colors whitespace-nowrap cursor-pointer ${
      active
        ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
        : 'bg-slate-950/70 border-slate-800 text-slate-500 hover:text-slate-300'
    }`}
  >
    {label}
  </button>
);
