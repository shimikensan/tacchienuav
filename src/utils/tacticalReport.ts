import { jsPDF } from 'jspdf';
import type {
  AESARadarParams,
  EOIRCameraParams,
  RFJammerParams,
  RFSensorParams,
  SensorFusionParams,
  StationCoords,
  SubsystemId,
  SwarmConfig,
  UAVTargetType,
} from '../types/cuas';
import { UAV_TARGET_SPECS } from './physics';

export type TacticalEventCategory = 'DETECTION' | 'SUPPRESSION' | 'SYSTEM';
export type TacticalEventSeverity = 'info' | 'warning' | 'critical' | 'success';

export interface TacticalEventLogEntry {
  id: number;
  timestampMs: number;
  timeLabel: string;
  category: TacticalEventCategory;
  severity: TacticalEventSeverity;
  subsystem: SubsystemId;
  title: string;
  targetLabel: string;
  distanceM: number | null;
  azimuthDeg: number | null;
  altitudeM: number | null;
  snrDb: number | null;
  jsRatioDb: number | null;
  detail: string;
}

export interface TelemetryHistorySample {
  seq: number;
  timestampMs: number;
  timeLabel: string;
  snrDb: number;
  jsRatioDb: number | null;
  rawJsRatioDb: number;
  txEnabled: boolean;
  autonomousSilent: boolean;
  distanceM: number;
  aesaStatus: string;
  failSafeState: string;
  rfStatus: string;
  remoteIdStatus: string;
}

export interface TacticalReportContext {
  sessionStartedAtMs: number;
  coords: StationCoords;
  subsystem: SubsystemId;
  uavType: UAVTargetType;
  urbanMode: boolean;
  rfSensor: RFSensorParams;
  aesaRadar: AESARadarParams;
  eoIr: EOIRCameraParams;
  rfJammer: RFJammerParams;
  sensorFusion: SensorFusionParams;
  swarm: SwarmConfig;
}

export interface TacticalReportStats {
  detectionEvents: number;
  suppressionEvents: number;
  ridDecodedEvents: number;
  peakSnrDb: number | null;
  avgSnrDb: number | null;
  peakJsDb: number | null;
  minDistanceM: number | null;
}

const SUBSYSTEM_LABEL: Record<SubsystemId, string> = {
  'rf-sensor': 'Cảm biến RF & RID',
  'aesa-radar': 'Radar AESA',
  'eo-ir': 'Quang học EO/IR',
  'sensor-fusion': 'Hợp nhất Slew-to-Cue',
  'rf-jammer': 'Chế áp điện tử',
};

const CATEGORY_LABEL: Record<TacticalEventCategory, string> = {
  DETECTION: 'Phát hiện',
  SUPPRESSION: 'Chế áp',
  SYSTEM: 'Hệ thống',
};

export function computeTacticalStats(
  events: TacticalEventLogEntry[],
  samples: TelemetryHistorySample[]
): TacticalReportStats {
  let detectionEvents = 0;
  let suppressionEvents = 0;
  let ridDecodedEvents = 0;

  for (const ev of events) {
    if (ev.category === 'DETECTION') detectionEvents += 1;
    if (ev.category === 'SUPPRESSION') suppressionEvents += 1;
    if (ev.title.includes('Remote ID')) ridDecodedEvents += 1;
  }

  let peakSnr = -Infinity;
  let sumSnr = 0;
  let snrCount = 0;
  let peakJs = -Infinity;
  let minDist = Infinity;

  for (const s of samples) {
    if (Number.isFinite(s.snrDb)) {
      if (s.snrDb > peakSnr) peakSnr = s.snrDb;
      sumSnr += s.snrDb;
      snrCount += 1;
    }
    if (s.jsRatioDb !== null && Number.isFinite(s.jsRatioDb)) {
      if (s.jsRatioDb > peakJs) peakJs = s.jsRatioDb;
    }
    if (Number.isFinite(s.distanceM) && s.distanceM < minDist) {
      minDist = s.distanceM;
    }
  }

  return {
    detectionEvents,
    suppressionEvents,
    ridDecodedEvents,
    peakSnrDb: snrCount > 0 ? Number(peakSnr.toFixed(1)) : null,
    avgSnrDb: snrCount > 0 ? Number((sumSnr / snrCount).toFixed(1)) : null,
    peakJsDb: Number.isFinite(peakJs) ? Number(peakJs.toFixed(1)) : null,
    minDistanceM: Number.isFinite(minDist) ? Math.round(minDist) : null,
  };
}

function formatDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

function buildFileTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes()
  )}${pad(d.getSeconds())}`;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ============================================================================
 * CSV EXPORT (UTF-8 WITH BOM FOR EXCEL & GOOGLE SHEETS)
 * ============================================================================ */

export function exportTacticalReportCSV(
  context: TacticalReportContext,
  events: TacticalEventLogEntry[],
  samples: TelemetryHistorySample[]
) {
  const now = Date.now();
  const stats = computeTacticalStats(events, samples);
  const uavSpec = UAV_TARGET_SPECS[context.uavType];

  const rows: string[] = [];
  const pushRow = (cells: (string | number | null | undefined)[]) => {
    rows.push(cells.map(escapeCsvCell).join(','));
  };

  pushRow(['BÁO CÁO TÓM TẮT CHIẾN THUẬT TÁC CHIẾN ĐIỆN TỬ (C-UAS 3D TACTICAL SIMULATOR)']);
  pushRow(['Thời gian xuất báo cáo', formatDateTime(now)]);
  pushRow(['Bắt đầu phiên mô phỏng', formatDateTime(context.sessionStartedAtMs)]);
  pushRow(['Tọa độ trạm phòng thủ', `${context.coords.lat.toFixed(5)}°N, ${context.coords.lng.toFixed(5)}°E`]);
  pushRow(['Phân hệ đang chọn', SUBSYSTEM_LABEL[context.subsystem]]);
  pushRow(['Loại mục tiêu UAV', uavSpec ? uavSpec.label : context.uavType]);
  pushRow([
    'Chế độ bay UAV',
    context.rfSensor.uavFlightMode === 'autonomous_silent'
      ? 'Bay tự hành (Im lặng RF 0 mW)'
      : 'Điều khiển RC (Phát RF)',
  ]);
  pushRow([
    'Kịch bản bầy đàn UAV',
    context.swarm.enabled
      ? `BẬT (${context.swarm.count} UAV · ${context.swarm.formation} · ${context.swarm.radarMaxChannels} kênh AESA)`
      : 'TẮT (Mục tiêu đơn lẻ)',
  ]);
  pushRow(['Môi trường đô thị 3D (LOS)', context.urbanMode ? 'BẬT' : 'TẮT']);
  pushRow([
    'Cấu hình Radar AESA',
    `${context.aesaRadar.band}-Band · Pt ${context.aesaRadar.txPowerW}W · G ${context.aesaRadar.antennaGainDb} dB · ${context.aesaRadar.arrayConfig} · Thời tiết ${context.aesaRadar.weather}`,
  ]);
  pushRow([
    'Cấu hình Chế áp điện tử',
    `${context.rfJammer.countermeasureMode} · TX ${context.rfJammer.txEnabled ? 'ON' : 'OFF'} · ${context.rfJammer.txPowerW}W · ${context.rfJammer.antennaType}`,
  ]);
  pushRow([]);
  pushRow(['CHỈ SỐ TỔNG HỢP PHIÊN']);
  pushRow(['Tổng sự kiện phát hiện', stats.detectionEvents]);
  pushRow(['Tổng sự kiện chế áp / Fail-Safe', stats.suppressionEvents]);
  pushRow(['Số lần giải mã Remote ID', stats.ridDecodedEvents]);
  pushRow(['Đỉnh SNR Radar AESA (dB)', stats.peakSnrDb ?? '--']);
  pushRow(['Trung bình SNR Radar AESA (dB)', stats.avgSnrDb ?? '--']);
  pushRow(['Đỉnh hệ số gây nhiễu J/S (dB)', stats.peakJsDb ?? '--']);
  pushRow(['Cự ly UAV gần nhất (m)', stats.minDistanceM ?? '--']);
  pushRow([]);

  pushRow(['NHẬT KÝ SỰ KIỆN PHÁT HIỆN VÀ CHẾ ÁP UAV']);
  pushRow([
    'STT',
    'Thời gian',
    'Nhóm sự kiện',
    'Phân hệ',
    'Tiêu đề sự kiện',
    'Mục tiêu / ID',
    'Cự ly (m)',
    'Phương vị (°)',
    'Độ cao (m)',
    'SNR AESA (dB)',
    'Hệ số J/S (dB)',
    'Chi tiết chiến thuật',
  ]);

  events.forEach((ev, idx) => {
    pushRow([
      idx + 1,
      ev.timeLabel,
      CATEGORY_LABEL[ev.category],
      SUBSYSTEM_LABEL[ev.subsystem],
      ev.title,
      ev.targetLabel,
      ev.distanceM !== null ? Math.round(ev.distanceM) : '',
      ev.azimuthDeg !== null ? Math.round(ev.azimuthDeg) : '',
      ev.altitudeM !== null ? Math.round(ev.altitudeM) : '',
      ev.snrDb !== null ? ev.snrDb.toFixed(1) : '',
      ev.jsRatioDb !== null ? ev.jsRatioDb.toFixed(1) : '',
      ev.detail,
    ]);
  });

  pushRow([]);
  pushRow(['CHUỖI LỊCH SỬ TELEMETRY THỜI GIAN THỰC (SNR RADAR AESA & HỆ SỐ J/S)']);
  pushRow([
    'Mẫu',
    'Thời gian',
    'Cự ly UAV (m)',
    'SNR Radar AESA (dB)',
    'Trạng thái AESA',
    'Hệ số J/S (dB)',
    'TX Chế áp',
    'Trạng thái Fail-Safe',
    'Trạng thái RF',
    'Trạng thái Remote ID',
  ]);

  samples.forEach((s) => {
    pushRow([
      s.seq,
      s.timeLabel,
      s.distanceM,
      s.snrDb.toFixed(1),
      s.aesaStatus,
      s.autonomousSilent ? 'RF_SILENT' : s.txEnabled ? s.rawJsRatioDb.toFixed(1) : 'TX_OFF',
      s.txEnabled ? 'ON' : 'OFF',
      s.failSafeState,
      s.rfStatus,
      s.remoteIdStatus,
    ]);
  });

  const csvContent = `\uFEFF${rows.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `cuas-ew-report-${buildFileTimestamp(now)}.csv`);
}

/* ============================================================================
 * PDF EXPORT (HIGH-DPI UNICODE CANVAS PAGES -> MULTIPAGE A4 jsPDF)
 * ============================================================================ */

const PAGE_W = 1240;
const PAGE_H = 1754; // A4 ratio (210 x 297 mm) at ~150 DPI
const MARGIN_X = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

function createA4Canvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas để kết xuất PDF.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}...`).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return `${text.slice(0, Math.max(0, lo))}...`;
}

function drawReportSparkline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  samples: TelemetryHistorySample[]
) {
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  const padL = 56;
  const padR = 24;
  const padT = 34;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minDb = -28;
  const maxDb = 55;
  const toY = (db: number) =>
    padT + y + plotH * (1 - Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb))));

  // Title + Legend inside chart box
  ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('Biểu đồ lịch sử SNR Radar AESA & Hệ số gây nhiễu J/S (dB)', x + 16, y + 22);

  ctx.font = '13px "JetBrains Mono", monospace';
  ctx.fillStyle = '#34d399';
  ctx.fillText('● SNR Radar AESA', x + w - 340, y + 22);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('● Hệ số J/S', x + w - 155, y + 22);

  // Horizontal grid lines
  ctx.font = '12px "JetBrains Mono", monospace';
  for (const val of [-20, 0, 13, 30, 50]) {
    const gy = toY(val);
    ctx.strokeStyle = val === 13 ? 'rgba(16,185,129,0.45)' : 'rgba(71,85,105,0.45)';
    ctx.setLineDash(val === 13 ? [6, 5] : [3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + padL, gy);
    ctx.lineTo(x + w - padR, gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = val === 13 ? '#6ee7b7' : '#94a3b8';
    ctx.fillText(`${val}`, x + 14, gy + 4);
  }

  // +3 dB Jamming threshold reference line
  const jamThreshY = toY(3);
  ctx.strokeStyle = 'rgba(245,158,11,0.5)';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(x + padL, jamThreshY);
  ctx.lineTo(x + w - padR, jamThreshY);
  ctx.stroke();
  ctx.setLineDash([]);

  if (samples.length >= 2) {
    const stepX = plotW / Math.max(1, samples.length - 1);

    // SNR Radar AESA curve
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    samples.forEach((s, i) => {
      const px = x + padL + i * stepX;
      const py = toY(s.snrDb);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Jammer J/S curve (segmented where non-null)
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    let penDown = false;
    ctx.beginPath();
    samples.forEach((s, i) => {
      if (s.jsRatioDb === null) {
        penDown = false;
        return;
      }
      const px = x + padL + i * stepX;
      const py = toY(s.jsRatioDb);
      if (!penDown) {
        ctx.moveTo(px, py);
        penDown = true;
      } else {
        ctx.lineTo(px, py);
      }
    });
    ctx.stroke();

    // X-axis time markers
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px "JetBrains Mono", monospace';
    const indices = [0, Math.floor(samples.length / 2), samples.length - 1];
    indices.forEach((idx, k) => {
      const s = samples[idx];
      if (!s) return;
      const tx = x + padL + idx * stepX;
      const alignOffset = k === 2 ? -44 : k === 1 ? -20 : 0;
      ctx.fillText(s.timeLabel, tx + alignOffset, y + h - 10);
    });
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Chưa đủ mẫu chuỗi thời gian để vẽ đồ thị.', x + padL + 20, y + h / 2);
  }

  ctx.restore();
}

export function exportTacticalReportPDF(
  context: TacticalReportContext,
  events: TacticalEventLogEntry[],
  samples: TelemetryHistorySample[]
) {
  const now = Date.now();
  const stats = computeTacticalStats(events, samples);
  const uavSpec = UAV_TARGET_SPECS[context.uavType];

  const pages: HTMLCanvasElement[] = [];

  // ----- PAGE 1: EXECUTIVE SUMMARY + CONFIG + KPI + CHART + FIRST EVENTS -----
  const p1 = createA4Canvas();
  pages.push(p1.canvas);
  const ctx = p1.ctx;

  // Header Banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, PAGE_W, 138);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(0, 134, PAGE_W, 4);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('C-UAS 3D TACTICAL SIMULATOR · BÁO CÁO TÁC CHIẾN ĐIỆN TỬ', MARGIN_X, 42);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TÓM TẮT LỊCH SỬ PHÁT HIỆN & CHẾ ÁP UAV', MARGIN_X, 82);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '14px "JetBrains Mono", monospace';
  ctx.fillText(
    `Xuất lúc: ${formatDateTime(now)}   |   Trạm: ${context.coords.lat.toFixed(
      4
    )}°N, ${context.coords.lng.toFixed(4)}°E`,
    MARGIN_X,
    114
  );

  let curY = 166;

  // Configuration Summary Panel
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(MARGIN_X, curY, CONTENT_W, 140);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(MARGIN_X, curY, CONTENT_W, 140);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Tham số tác chiến & kịch bản mô phỏng', MARGIN_X + 18, curY + 28);

  const leftColX = MARGIN_X + 18;
  const rightColX = MARGIN_X + CONTENT_W / 2 + 12;
  ctx.font = '14px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#334155';

  const leftRows = [
    `Phân hệ hoạt động: ${SUBSYSTEM_LABEL[context.subsystem]}`,
    `Mục tiêu UAV: ${uavSpec ? uavSpec.label : context.uavType}`,
    `Chế độ bay: ${
      context.rfSensor.uavFlightMode === 'autonomous_silent'
        ? 'Bay tự hành (Im lặng RF 0 mW)'
        : 'Điều khiển RC (Phát RF)'
    }`,
    `Đô thị 3D (NLOS): ${context.urbanMode ? 'BẬT' : 'TẮT'}`,
  ];
  const rightRows = [
    `Bầy đàn UAV: ${
      context.swarm.enabled
        ? `BẬT (${context.swarm.count} chiếc · ${context.swarm.radarMaxChannels} kênh AESA)`
        : 'TẮT (Đơn mục tiêu)'
    }`,
    `Radar AESA: ${context.aesaRadar.band}-Band · ${context.aesaRadar.txPowerW}W · ${context.aesaRadar.arrayConfig}`,
    `Chế áp điện tử: ${context.rfJammer.countermeasureMode} · ${context.rfJammer.txPowerW}W (${
      context.rfJammer.txEnabled ? 'TX ON' : 'TX OFF'
    })`,
    `Bắt đầu phiên: ${formatDateTime(context.sessionStartedAtMs)}`,
  ];

  leftRows.forEach((line, i) => {
    ctx.fillText(truncateText(ctx, line, CONTENT_W / 2 - 28), leftColX, curY + 56 + i * 22);
  });
  rightRows.forEach((line, i) => {
    ctx.fillText(truncateText(ctx, line, CONTENT_W / 2 - 28), rightColX, curY + 56 + i * 22);
  });

  curY += 162;

  // 4 KPI Metric Cards
  const cardGap = 16;
  const cardW = (CONTENT_W - cardGap * 3) / 4;
  const cardH = 88;
  const kpis = [
    {
      label: 'SỰ KIỆN PHÁT HIỆN',
      value: `${stats.detectionEvents}`,
      sub: `Remote ID: ${stats.ridDecodedEvents} lần`,
      accent: '#0284c7',
    },
    {
      label: 'LẦN CHẾ ÁP / FAIL-SAFE',
      value: `${stats.suppressionEvents}`,
      sub: `Cự ly min: ${stats.minDistanceM !== null ? `${stats.minDistanceM} m` : '--'}`,
      accent: '#d97706',
    },
    {
      label: 'ĐỈNH SNR RADAR AESA',
      value: stats.peakSnrDb !== null ? `${stats.peakSnrDb >= 0 ? '+' : ''}${stats.peakSnrDb} dB` : '--',
      sub: `TB: ${stats.avgSnrDb !== null ? `${stats.avgSnrDb >= 0 ? '+' : ''}${stats.avgSnrDb} dB` : '--'}`,
      accent: '#059669',
    },
    {
      label: 'ĐỈNH HỆ SỐ J/S',
      value: stats.peakJsDb !== null ? `${stats.peakJsDb >= 0 ? '+' : ''}${stats.peakJsDb} dB` : '--',
      sub: `Ngưỡng hiệu lực: +3.0 dB`,
      accent: '#e11d48',
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cx = MARGIN_X + idx * (cardW + cardGap);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(cx, curY, cardW, cardH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx, curY, cardW, cardH);

    ctx.fillStyle = kpi.accent;
    ctx.fillRect(cx, curY, cardW, 4);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillText(kpi.label, cx + 12, curY + 24);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "JetBrains Mono", monospace';
    ctx.fillText(kpi.value, cx + 12, curY + 54);

    ctx.fillStyle = '#64748b';
    ctx.font = '12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kpi.sub, cx + 12, curY + 76);
  });

  curY += cardH + 22;

  // Embedded SNR & J/S History Chart
  drawReportSparkline(ctx, MARGIN_X, curY, CONTENT_W, 240, samples);
  curY += 268;

  // Event Log Table Section Helper
  const drawTableHeader = (tCtx: CanvasRenderingContext2D, y: number, titleText: string) => {
    tCtx.fillStyle = '#0f172a';
    tCtx.font = 'bold 17px "Plus Jakarta Sans", sans-serif';
    tCtx.fillText(titleText, MARGIN_X, y);

    const headerY = y + 14;
    tCtx.fillStyle = '#1e293b';
    tCtx.fillRect(MARGIN_X, headerY, CONTENT_W, 34);

    tCtx.fillStyle = '#f8fafc';
    tCtx.font = 'bold 12px "JetBrains Mono", monospace';
    tCtx.fillText('THỜI GIAN', MARGIN_X + 10, headerY + 21);
    tCtx.fillText('NHÓM', MARGIN_X + 102, headerY + 21);
    tCtx.fillText('SỰ KIỆN / MỤC TIÊU', MARGIN_X + 195, headerY + 21);
    tCtx.fillText('CỰ LY', MARGIN_X + 610, headerY + 21);
    tCtx.fillText('SNR / J/S', MARGIN_X + 700, headerY + 21);
    tCtx.fillText('CHI TIẾT TÁC CHIẾN', MARGIN_X + 835, headerY + 21);

    return headerY + 34;
  };

  let rowY = drawTableHeader(
    ctx,
    curY,
    `Nhật ký phát hiện & chế áp UAV (${events.length} sự kiện)`
  );

  const ROW_H = 44;
  const MAX_Y = PAGE_H - 72;

  if (events.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Chưa ghi nhận sự kiện phát hiện hoặc chế áp nào trong phiên này.', MARGIN_X + 12, rowY + 32);
  } else {
    let activeCtx = ctx;
    events.forEach((ev, idx) => {
      if (rowY + ROW_H > MAX_Y) {
        const nextPage = createA4Canvas();
        pages.push(nextPage.canvas);
        activeCtx = nextPage.ctx;

        // Compact header on continuation pages
        activeCtx.fillStyle = '#0f172a';
        activeCtx.fillRect(0, 0, PAGE_W, 74);
        activeCtx.fillStyle = '#38bdf8';
        activeCtx.font = 'bold 13px "JetBrains Mono", monospace';
        activeCtx.fillText('C-UAS 3D TACTICAL SIMULATOR · NHẬT KÝ SỰ KIỆN (TIẾP THEO)', MARGIN_X, 44);

        rowY = drawTableHeader(activeCtx, 108, 'Nhật ký phát hiện & chế áp UAV (tiếp theo)');
      }

      activeCtx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
      activeCtx.fillRect(MARGIN_X, rowY, CONTENT_W, ROW_H);
      activeCtx.strokeStyle = '#e2e8f0';
      activeCtx.lineWidth = 1;
      activeCtx.beginPath();
      activeCtx.moveTo(MARGIN_X, rowY + ROW_H);
      activeCtx.lineTo(MARGIN_X + CONTENT_W, rowY + ROW_H);
      activeCtx.stroke();

      activeCtx.fillStyle = '#334155';
      activeCtx.font = '12px "JetBrains Mono", monospace';
      activeCtx.fillText(ev.timeLabel, MARGIN_X + 10, rowY + 26);

      const catColor =
        ev.category === 'SUPPRESSION'
          ? '#d97706'
          : ev.category === 'DETECTION'
            ? '#0284c7'
            : '#64748b';
      activeCtx.fillStyle = catColor;
      activeCtx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
      activeCtx.fillText(CATEGORY_LABEL[ev.category], MARGIN_X + 102, rowY + 26);

      activeCtx.fillStyle = '#0f172a';
      activeCtx.font = 'bold 12.5px "Plus Jakarta Sans", sans-serif';
      activeCtx.fillText(truncateText(activeCtx, ev.title, 405), MARGIN_X + 195, rowY + 19);
      activeCtx.fillStyle = '#475569';
      activeCtx.font = '11.5px "JetBrains Mono", monospace';
      activeCtx.fillText(
        truncateText(activeCtx, `${SUBSYSTEM_LABEL[ev.subsystem]} · ${ev.targetLabel}`, 405),
        MARGIN_X + 195,
        rowY + 36
      );

      activeCtx.fillStyle = '#1e293b';
      activeCtx.font = '12px "JetBrains Mono", monospace';
      activeCtx.fillText(
        ev.distanceM !== null ? `${Math.round(ev.distanceM)} m` : '--',
        MARGIN_X + 610,
        rowY + 26
      );

      const snrStr = ev.snrDb !== null ? `${ev.snrDb >= 0 ? '+' : ''}${ev.snrDb.toFixed(1)}` : '--';
      const jsStr = ev.jsRatioDb !== null ? `${ev.jsRatioDb >= 0 ? '+' : ''}${ev.jsRatioDb.toFixed(1)}` : '--';
      activeCtx.fillText(`${snrStr} / ${jsStr}`, MARGIN_X + 700, rowY + 26);

      activeCtx.fillStyle = '#334155';
      activeCtx.font = '11.5px "Plus Jakarta Sans", sans-serif';
      activeCtx.fillText(truncateText(activeCtx, ev.detail, 265), MARGIN_X + 835, rowY + 26);

      rowY += ROW_H;
    });
  }

  // Stamp page footers and pack into jsPDF A4
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((canvas, idx) => {
    const pCtx = canvas.getContext('2d');
    if (pCtx) {
      pCtx.strokeStyle = '#cbd5e1';
      pCtx.lineWidth = 1;
      pCtx.beginPath();
      pCtx.moveTo(MARGIN_X, PAGE_H - 46);
      pCtx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 46);
      pCtx.stroke();

      pCtx.fillStyle = '#64748b';
      pCtx.font = '12px "JetBrains Mono", monospace';
      pCtx.fillText(
        `C-UAS 3D Tactical Simulator · Báo cáo tác chiến điện tử`,
        MARGIN_X,
        PAGE_H - 22
      );
      pCtx.fillText(`Trang ${idx + 1} / ${pages.length}`, PAGE_W - MARGIN_X - 96, PAGE_H - 22);
    }

    if (idx > 0) {
      pdf.addPage('a4', 'portrait');
    }
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  pdf.save(`cuas-ew-report-${buildFileTimestamp(now)}.pdf`);
}
