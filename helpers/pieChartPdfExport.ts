import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { DistributionSlice } from './surveyAnalytics';

export type PieChartPdfSection = {
  title: string;
  data: DistributionSlice[];
};

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
const SIZE = 280;
const CX = SIZE / 2;
const CY = SIZE / 2;
const INNER_R = 48;
const OUTER_R = 92;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sliceAngles(total: number, values: number[], index: number) {
  const before = values.slice(0, index).reduce((s, v) => s + v, 0);
  const value = values[index];
  const start = (before / total) * 2 * Math.PI - Math.PI / 2;
  const end = ((before + value) / total) * 2 * Math.PI - Math.PI / 2;
  return { start, end, mid: (start + end) / 2, pct: value / total };
}

function arcPath(start: number, end: number, innerR: number, outerR: number) {
  const x1 = CX + outerR * Math.cos(start);
  const y1 = CY + outerR * Math.sin(start);
  const x2 = CX + outerR * Math.cos(end);
  const y2 = CY + outerR * Math.sin(end);
  const x3 = CX + innerR * Math.cos(end);
  const y3 = CY + innerR * Math.sin(end);
  const x4 = CX + innerR * Math.cos(start);
  const y4 = CY + innerR * Math.sin(start);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 ${large} 0 ${x4} ${y4} Z`;
}

function donutSvg(data: DistributionSlice[]): string {
  const total = data.reduce((sum, row) => sum + row.value, 0);
  if (total <= 0) return '';
  const values = data.map((row) => row.value);
  const slices = data
    .map((row, index) => {
      const { start, end, mid, pct } = sliceAngles(total, values, index);
      const color = COLORS[index % COLORS.length];
      const lx0 = CX + OUTER_R * Math.cos(mid);
      const ly0 = CY + OUTER_R * Math.sin(mid);
      const lx1 = CX + (OUTER_R + 16) * Math.cos(mid);
      const ly1 = CY + (OUTER_R + 16) * Math.sin(mid);
      const anchor = lx1 > CX ? 'start' : 'end';
      const label =
        pct >= 0.055
          ? `<line x1="${lx0}" y1="${ly0}" x2="${lx1}" y2="${ly1}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3" />
             <text x="${lx1}" y="${ly1}" fill="#475569" font-size="10" font-weight="600" text-anchor="${anchor}" dominant-baseline="middle">${Math.round(pct * 100)}%</text>`
          : '';
      return `<path d="${arcPath(start, end, INNER_R, OUTER_R)}" fill="${color}" />${label}`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${slices}</svg>`;
}

function sectionHtml(section: PieChartPdfSection): string {
  const total = section.data.reduce((sum, row) => sum + row.value, 0);
  if (total <= 0) return '';
  const legend = section.data
    .map((row, index) => {
      const pct = Math.round((row.value / total) * 100);
      const color = COLORS[index % COLORS.length];
      return `<div class="legend-row"><span class="dot" style="background:${color}"></span><span>${escapeHtml(row.name)} — ${row.value} (${pct}%)</span></div>`;
    })
    .join('');
  return `
    <section class="chart-page">
      <h2>${escapeHtml(section.title)}</h2>
      <p class="meta">Total responses in chart: ${total}</p>
      <div class="chart">${donutSvg(section.data)}</div>
      <div class="legend">${legend}</div>
    </section>`;
}

function buildHtml(sections: PieChartPdfSection[], scopeLabel: string): string {
  const body = sections.map(sectionHtml).filter(Boolean).join('');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #0f172a; padding: 24px; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    .scope { font-size: 12px; color: #64748b; margin-bottom: 20px; }
    .chart-page { page-break-after: always; margin-bottom: 24px; }
    h2 { font-size: 14px; margin: 0 0 6px; color: #4338ca; }
    .meta { font-size: 11px; color: #64748b; margin: 0 0 10px; }
    .chart { text-align: center; margin: 8px 0 12px; }
    .legend-row { display: flex; align-items: flex-start; gap: 8px; font-size: 11px; margin: 0 0 4px; }
    .dot { width: 10px; height: 10px; border-radius: 5px; margin-top: 2px; flex: 0 0 10px; }
  </style>
</head>
<body>
  <h1>PulseSync Insights — pie charts</h1>
  <p class="scope">Scope: ${escapeHtml(scopeLabel)}</p>
  ${body || '<p>No chart data for this selection.</p>'}
</body>
</html>`;
}

export async function downloadPieChartsAsPdf(
  sections: PieChartPdfSection[],
  fileName: string,
  scopeLabel = 'All data',
): Promise<void> {
  const nonEmpty = sections.filter((s) => s.data.some((d) => d.value > 0));
  if (nonEmpty.length === 0) {
    throw new Error('No charts to export for the current filters.');
  }
  const html = buildHtml(nonEmpty, scopeLabel);
  const { uri } = await Print.printToFileAsync({ html });
  const safeName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: safeName,
  });
}
