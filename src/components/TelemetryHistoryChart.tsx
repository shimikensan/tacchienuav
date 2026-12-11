import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, ChevronDown, ChevronUp, Pause, Play, Trash2 } from 'lucide-react';
import type { RFJammerParams, SimulationTelemetry } from '../types/cuas';
import type { TelemetryHistorySample } from '../utils/tacticalReport';

interface TelemetryHistoryChartProps {
  telemetry: SimulationTelemetry | null;
  rfJammer: RFJammerParams;
  panelCollapsed: boolean;
  samples: TelemetryHistorySample[];
  paused: boolean;
  onTogglePause: () => void;
  onClearSamples: () => void;
}

type SeriesFilter = 'both' | 'snr' | 'js';

const DISPLAY_WINDOW = 90;

interface CustomTooltipPayloadItem {
  dataKey?: string;
  value?: number | null;
  payload?: TelemetryHistorySample;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
}

const ChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-slate-700/90 bg-slate-950/95 px-2.5 py-2 shadow-xl backdrop-blur-md text-[10.5px] font-mono tabular-nums space-y-1">
      <div className="flex items-center justify-between gap-4 text-slate-400 border-b border-slate-800 pb-1">
        <span>t = {label}</span>
        <span>R = {pt.distanceM} m</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-emerald-300">SNR Radar AESA:</span>
        <strong className="text-emerald-200">
          {pt.snrDb >= 0 ? '+' : ''}
          {pt.snrDb.toFixed(1)} dB
        </strong>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-amber-300">Hệ số gây nhiễu J/S:</span>
        <strong className="text-amber-200">
          {pt.autonomousSilent
            ? 'MÙ RF (Tự hành)'
            : !pt.txEnabled
              ? 'TX OFF'
              : `${pt.rawJsRatioDb >= 0 ? '+' : ''}${pt.rawJsRatioDb.toFixed(1)} dB`}
        </strong>
      </div>
      <div className="text-[9.5px] text-slate-400 pt-0.5 border-t border-slate-800/80 flex items-center justify-between gap-3">
        <span>AESA: {pt.aesaStatus}</span>
        <span>Jam: {pt.failSafeState}</span>
      </div>
    </div>
  );
};

export const TelemetryHistoryChart: React.FC<TelemetryHistoryChartProps> = ({
  telemetry,
  rfJammer,
  panelCollapsed,
  samples,
  paused,
  onTogglePause,
  onClearSamples,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilter>('both');

  const history = useMemo(
    () =>
      samples.length > DISPLAY_WINDOW
        ? samples.slice(samples.length - DISPLAY_WINDOW)
        : samples,
    [samples]
  );

  const liveSnr = telemetry ? telemetry.aesaRadar.snrDb : null;
  const liveJs =
    telemetry && rfJammer.txEnabled && !telemetry.rfSensor.autonomousSilent
      ? telemetry.rfJammer.jsRatioDb
      : null;

  const showSnr = seriesFilter === 'both' || seriesFilter === 'snr';
  const showJs = seriesFilter === 'both' || seriesFilter === 'js';

  const chartStats = useMemo(() => {
    if (history.length === 0) return { peakSnr: '--', peakJs: '--' };
    let maxSnr = -Infinity;
    let maxJs = -Infinity;
    for (const p of history) {
      if (p.snrDb > maxSnr) maxSnr = p.snrDb;
      if (p.jsRatioDb !== null && p.jsRatioDb > maxJs) maxJs = p.jsRatioDb;
    }
    return {
      peakSnr: Number.isFinite(maxSnr) ? `${maxSnr >= 0 ? '+' : ''}${maxSnr.toFixed(1)}` : '--',
      peakJs: Number.isFinite(maxJs) ? `${maxJs >= 0 ? '+' : ''}${maxJs.toFixed(1)}` : '--',
    };
  }, [history]);

  return (
    <section
      aria-label="Biểu đồ lịch sử SNR Radar AESA và hệ số gây nhiễu J/S"
      className={`fixed bottom-3 z-20 hidden lg:block w-[430px] max-w-[calc(100vw-720px)] min-w-[320px] rounded-lg border border-slate-700/85 bg-slate-900/88 backdrop-blur-md shadow-2xl overflow-hidden transition-all ${
        panelCollapsed ? 'right-14' : 'right-[352px]'
      }`}
    >
      {/* Header Bar */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 bg-slate-950/65 ${
          collapsed ? '' : 'border-b border-slate-700/80'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wide text-slate-100 truncate">
            Lịch sử SNR AESA &amp; J/S
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!collapsed && (
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-slate-900/90 border border-slate-800 mr-1">
              {(
                [
                  { id: 'both', label: 'Cả hai' },
                  { id: 'snr', label: 'SNR' },
                  { id: 'js', label: 'J/S' },
                ] as { id: SeriesFilter; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSeriesFilter(item.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    seriesFilter === item.id
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {!collapsed && (
            <>
              <button
                type="button"
                onClick={onTogglePause}
                title={paused ? 'Tiếp tục ghi biểu đồ' : 'Tạm dừng biểu đồ'}
                aria-label={paused ? 'Tiếp tục ghi biểu đồ' : 'Tạm dừng biểu đồ'}
                className={`p-1 rounded transition-colors cursor-pointer ${
                  paused
                    ? 'text-amber-300 bg-amber-500/15'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onClearSamples}
                title="Xóa lịch sử biểu đồ"
                aria-label="Xóa lịch sử biểu đồ"
                className="p-1 text-slate-400 hover:text-rose-300 rounded transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Mở rộng biểu đồ lịch sử' : 'Thu gọn biểu đồ lịch sử'}
            className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Collapsible Chart Body */}
      {!collapsed && (
        <div>
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-slate-800/80 bg-slate-950/45 text-[10.5px] font-mono tabular-nums">
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="text-emerald-300">
                SNR:{' '}
                <strong>
                  {liveSnr !== null ? `${liveSnr >= 0 ? '+' : ''}${liveSnr.toFixed(1)} dB` : '--'}
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-amber-300">
                J/S:{' '}
                <strong>
                  {telemetry?.rfSensor.autonomousSilent
                    ? 'MÙ RF'
                    : !rfJammer.txEnabled
                      ? 'TX OFF'
                      : liveJs !== null
                        ? `${liveJs >= 0 ? '+' : ''}${liveJs.toFixed(1)} dB`
                        : '--'}
                </strong>
              </span>
            </div>
            <div className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
              Peak {chartStats.peakSnr} / {chartStats.peakJs} dB
            </div>
          </div>

          <div className="h-[144px] w-full px-1.5 pt-2 pb-1 bg-slate-950/75">
            {history.length < 2 ? (
              <div className="h-full w-full flex items-center justify-center text-[11px] font-mono text-slate-500">
                Đang thu thập dữ liệu thời gian thực...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={history} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="cuasSnrGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(51, 65, 85, 0.45)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fill: '#64748b', fontSize: 9, fontFamily: 'JetBrains Mono, monospace' }}
                    tickLine={false}
                    axisLine={{ stroke: '#334155' }}
                    minTickGap={26}
                  />
                  <YAxis
                    domain={[-28, 55]}
                    ticks={[-20, 0, 13, 30, 50]}
                    tick={{ fill: '#94a3b8', fontSize: 9, fontFamily: 'JetBrains Mono, monospace' }}
                    tickLine={false}
                    axisLine={{ stroke: '#334155' }}
                    tickFormatter={(v: number) => `${v}`}
                  />
                  <Tooltip content={<ChartTooltip />} />

                  <ReferenceLine y={0} stroke="#475569" strokeOpacity={0.55} />

                  {showSnr && (
                    <ReferenceLine
                      y={13}
                      stroke="#10b981"
                      strokeDasharray="4 4"
                      strokeOpacity={0.75}
                      label={{
                        value: 'Radar +13 dB',
                        position: 'insideTopLeft',
                        fill: '#6ee7b7',
                        fontSize: 9,
                      }}
                    />
                  )}
                  {showJs && (
                    <ReferenceLine
                      y={3}
                      stroke="#f59e0b"
                      strokeDasharray="3 3"
                      strokeOpacity={0.75}
                      label={{
                        value: 'Jam +3 dB',
                        position: 'insideBottomLeft',
                        fill: '#fcd34d',
                        fontSize: 9,
                      }}
                    />
                  )}

                  {showSnr && (
                    <Area
                      type="monotone"
                      dataKey="snrDb"
                      name="SNR Radar AESA"
                      stroke="#34d399"
                      strokeWidth={1.8}
                      fill="url(#cuasSnrGradient)"
                      dot={false}
                      activeDot={{ r: 3.5, fill: '#34d399', stroke: '#022c22', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  )}
                  {showJs && (
                    <Line
                      type="monotone"
                      dataKey="jsRatioDb"
                      name="Hệ số J/S"
                      stroke="#f59e0b"
                      strokeWidth={1.9}
                      dot={false}
                      connectNulls={false}
                      activeDot={{ r: 3.5, fill: '#f59e0b', stroke: '#451a03', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="flex items-center justify-between px-3 py-1 border-t border-slate-800/90 bg-slate-950/70 text-[9.5px] font-mono text-slate-400">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-emerald-300">
                <span className="inline-block w-3 h-0.5 bg-emerald-400" />
                SNR Radar (dB)
              </span>
              <span className="flex items-center gap-1.5 text-amber-300">
                <span className="inline-block w-3 h-0.5 bg-amber-400" />
                Hệ số J/S (dB)
              </span>
            </div>
            <span className="tabular-nums text-slate-500">{history.length} mẫu (0.4s)</span>
          </div>
        </div>
      )}
    </section>
  );
};
