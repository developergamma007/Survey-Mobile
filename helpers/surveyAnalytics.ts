import type { SurveyResponseRow } from './fieldRecords';

export type DistributionSlice = { name: string; value: number };

export function buildFieldDistribution(
  rows: SurveyResponseRow[],
  readValue: (row: SurveyResponseRow) => string | null | undefined,
  maxSlices = 8,
): DistributionSlice[] {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const raw = readValue(row)?.trim();
    if (!raw) continue;
    const name = raw.charAt(0).toUpperCase() + raw.slice(1);
    counts[name] = (counts[name] || 0) + 1;
  }
  const sorted = Object.entries(counts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  if (sorted.length <= maxSlices) return sorted;
  const head = sorted.slice(0, maxSlices - 1);
  const rest = sorted.slice(maxSlices - 1).reduce((sum, item) => sum + item.value, 0);
  if (rest > 0) head.push({ name: 'Other', value: rest });
  return head;
}

export function truncateLegendLabel(name: string, max = 28): string {
  if (name.length <= max) return name;
  return `${name.slice(0, max - 1).trim()}…`;
}

export function legendNameWithPercent(name: string, value: number, total: number): string {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return `${truncateLegendLabel(name)} (${pct}%)`;
}