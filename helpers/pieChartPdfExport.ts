import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { DistributionSlice } from './surveyAnalytics';

export type PieChartPdfSection = {
  title: string;
  data: DistributionSlice[];
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sectionHtml(section: PieChartPdfSection): string {
  const total = section.data.reduce((sum, row) => sum + row.value, 0);
  if (total <= 0) return '';
  const rows = section.data
    .map((row) => {
      const pct = Math.round((row.value / total) * 100);
      return `<tr><td>${escapeHtml(row.name)}</td><td align="right">${row.value}</td><td align="right">${pct}%</td></tr>`;
    })
    .join('');
  return `
    <section class="chart-page">
      <h2>${escapeHtml(section.title)}</h2>
      <p class="meta">Total responses in chart: ${total}</p>
      <table>
        <thead><tr><th>Answer</th><th align="right">Count</th><th align="right">%</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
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
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; }
    th { background: #f8fafc; text-align: left; }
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