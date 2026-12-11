import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeTacticalStats,
  exportTacticalReportCSV,
  exportTacticalReportPDF,
  type TacticalEventCategory,
  type TacticalEventLogEntry,
  type TacticalReportContext,
  type TelemetryHistorySample,
} from '../utils/tacticalReport';
import { UAV_TARGET_SPECS } from '../utils/physics';

interface ReportExportModalProps {
  open: boolean;
  onClose: () => void;
  context: TacticalReportContext;
  events: TacticalEventLogEntry[];
  samples: TelemetryHistorySample[];
  onClearHistory: () => void;
}

type EventFilter = 'ALL' | TacticalEventCategory;

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  open,
  onClose,
  context,
  events,
  samples,
  onClearHistory,
}) => {
  const [filter, setFilter] = useState<EventFilter>('ALL');
  const [exportStatus, setExportStatus] = useState<'idle' | 'pdf' | 'csv'>('idle');
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const stats = useMemo(() => computeTacticalStats(events, samples), [events, samples]);

  const filteredEvents = useMemo(() => {
    if (filter === 'ALL') return events;
    return events.filter((ev) => ev.category === filter);
  }, [events, filter]);

  if (!open) return null;

  const uavLabel = UAV_TARGET_SPECS[context.uavType]?.label ?? context.uavType;

  const handleExportPDF = () => {
    try {
      setExportError(null);
      exportTacticalReportPDF(context, events, samples);
      setExportStatus('pdf');
      window.setTimeout(() => setExportStatus('idle'), 2200);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Không thể tạo tệp PDF.');
    }
  };

  const handleExportCSV = () => {
    try {
      setExportError(null);
      exportTacticalReportCSV(context, events, samples);
      setExportStatus('csv');
      window.setTimeout(() => setExportStatus('idle'), 2200);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Không thể tạo tệp CSV.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xuất tóm tắt báo cáo chiến thuật tác chiến điện tử"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl border border-slate-700/85 bg-slate-900 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-wide text-slate-100 truncate">
              Báo cáo Chiến thuật Tác chiến Điện tử (C-UAS)
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
              <span>
                Trạm {context.coords.lat.toFixed(4)}°N, {context.coords.lng.toFixed(4)}°E
              </span>
              <span aria-hidden="true">·</span>
              <span>{uavLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {context.swarm.enabled
                  ? `Bầy đàn ${context.swarm.count} UAV`
                  : 'Mục tiêu đơn lẻ'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ báo cáo"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Key Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-4 border-b border-slate-800/90 bg-slate-950/35">
          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-400">Phát hiện UAV</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-sky-300">
              {stats.detectionEvents}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Remote ID: {stats.ridDecodedEvents} lần
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-400">Chế áp / Fail-Safe</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-300">
              {stats.suppressionEvents}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Cự ly min: {stats.minDistanceM !== null ? `${stats.minDistanceM} m` : '--'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-400">Đỉnh SNR Radar AESA</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-300">
              {stats.peakSnrDb !== null
                ? `${stats.peakSnrDb >= 0 ? '+' : ''}${stats.peakSnrDb.toFixed(1)} dB`
                : '--'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              TB:{' '}
              {stats.avgSnrDb !== null
                ? `${stats.avgSnrDb >= 0 ? '+' : ''}${stats.avgSnrDb.toFixed(1)} dB`
                : '--'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-400">Đỉnh hệ số J/S</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-300">
              {stats.peakJsDb !== null
                ? `${stats.peakJsDb >= 0 ? '+' : ''}${stats.peakJsDb.toFixed(1)} dB`
                : '--'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Chuỗi mẫu: {samples.length} điểm
            </div>
          </div>
        </div>

        {/* Filter Bar & Log Count */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950/90 border border-slate-800">
            {(
              [
                { id: 'ALL', label: `Tất cả (${events.length})` },
                { id: 'DETECTION', label: `Phát hiện (${stats.detectionEvents})` },
                { id: 'SUPPRESSION', label: `Chế áp (${stats.suppressionEvents})` },
              ] as { id: EventFilter; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filter === item.id
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClearHistory}
            disabled={events.length === 0 && samples.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-700/80 bg-slate-950/70 text-slate-300 hover:text-rose-300 hover:border-rose-500/50 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa nhật ký</span>
          </button>
        </div>

        {/* Scrollable Chronological Event Table */}
        <div className="flex-1 overflow-y-auto hud-scroll px-5 py-3">
          {filteredEvents.length === 0 ? (
            <div className="py-12 text-center text-xs font-mono text-slate-500">
              Chưa có sự kiện nào trong nhóm đã chọn. Hãy vận hành mô phỏng (quét Radar, giải mã Remote ID, hoặc bật phát chế áp) để ghi nhận lịch sử.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[10.5px] text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Thời gian</th>
                  <th className="py-2 pr-3 font-semibold">Nhóm</th>
                  <th className="py-2 pr-3 font-semibold">Sự kiện &amp; Mục tiêu</th>
                  <th className="py-2 pr-3 font-semibold text-right">Cự ly</th>
                  <th className="py-2 pr-3 font-semibold text-right">SNR / J/S</th>
                  <th className="py-2 font-semibold">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-800/35">
                    <td className="py-2 pr-3 text-slate-400 whitespace-nowrap align-top">
                      {ev.timeLabel}
                    </td>
                    <td
                      className={`py-2 pr-3 font-semibold whitespace-nowrap align-top ${
                        ev.category === 'SUPPRESSION'
                          ? 'text-amber-300'
                          : ev.category === 'DETECTION'
                            ? 'text-sky-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {ev.category === 'SUPPRESSION' ? 'Chế áp' : 'Phát hiện'}
                    </td>
                    <td className="py-2 pr-3 align-top">
                      <div className="font-sans font-semibold text-slate-100">{ev.title}</div>
                      <div className="text-[10.5px] text-slate-400">{ev.targetLabel}</div>
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-200 whitespace-nowrap align-top">
                      {ev.distanceM !== null ? `${Math.round(ev.distanceM)} m` : '--'}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap align-top">
                      <span className="text-emerald-300">
                        {ev.snrDb !== null ? `${ev.snrDb >= 0 ? '+' : ''}${ev.snrDb.toFixed(1)}` : '--'}
                      </span>
                      <span className="text-slate-600"> / </span>
                      <span className="text-amber-300">
                        {ev.jsRatioDb !== null
                          ? `${ev.jsRatioDb >= 0 ? '+' : ''}${ev.jsRatioDb.toFixed(1)}`
                          : '--'}
                      </span>
                    </td>
                    <td className="py-2 font-sans text-[11px] text-slate-300 align-top">
                      {ev.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-800 bg-slate-950/75">
          <div className="text-xs text-slate-400">
            {exportError ? (
              <span className="text-rose-400">{exportError}</span>
            ) : exportStatus === 'pdf' ? (
              <span className="text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                Đã tải xuống báo cáo PDF
              </span>
            ) : exportStatus === 'csv' ? (
              <span className="text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                Đã tải xuống dữ liệu CSV
              </span>
            ) : (
              <span>Bao gồm cấu hình trạm, biểu đồ SNR/J/S và toàn bộ nhật ký sự kiện.</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Xuất CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-sky-400/60 bg-sky-500/25 text-sky-100 hover:bg-sky-500/35 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Xuất PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
