import type { VolunteerAnalysisRow } from './volunteerAnalysisApi';

export type AnalysisView = 'surveyor' | 'ward' | 'date' | 'booth';

export type AnalysisColumn = { key: string; label: string };

export function volunteerAnalysisTableColumns(view: AnalysisView): AnalysisColumn[] {
  const metrics: AnalysisColumn[] = [
    { key: 'responses', label: 'Responses' },
    { key: 'gpsTagged', label: 'GPS' },
    { key: 'male', label: 'Male' },
    { key: 'female', label: 'Female' },
    { key: 'other', label: 'Other' },
    { key: 'latest', label: 'Latest survey' },
  ];
  if (view === 'surveyor') {
    return [{ key: 'name', label: 'Surveyor' }, { key: 'mobile', label: 'Mobile' }, ...metrics];
  }
  if (view === 'date') {
    return [{ key: 'name', label: 'Date' }, { key: 'surveyors', label: 'Surveyors' }, ...metrics];
  }
  if (view === 'booth') {
    return [
      { key: 'assembly', label: 'Assembly' },
      { key: 'ward', label: 'Ward' },
      { key: 'boothLabel', label: 'Polling Station' },
      { key: 'responses', label: 'Responses' },
      { key: 'surveyors', label: 'Surveyors' },
      { key: 'surveyorList', label: 'Surveyor names' },
      ...metrics.filter((c) => c.key !== 'responses'),
    ];
  }
  return [
    { key: 'assembly', label: 'Assembly' },
    { key: 'ward', label: 'Ward' },
    { key: 'responses', label: 'Responses' },
    { key: 'surveyors', label: 'Surveyors' },
    ...metrics.filter((c) => c.key !== 'responses'),
  ];
}

export function volunteerAnalysisSectionTitle(view: AnalysisView): string {
  if (view === 'surveyor') return 'Surveyor activity';
  if (view === 'ward') return 'Ward activity';
  if (view === 'date') return 'Date activity';
  if (view === 'booth') return 'Booth activity';
  return 'Activity';
}

export function volunteerRowPrimaryLabel(row: VolunteerAnalysisRow, view: AnalysisView): string {
  if (view === 'booth') return row.boothLabel?.trim() || row.name || '—';
  return row.name || '—';
}

export function volunteerRowSecondaryLabel(row: VolunteerAnalysisRow, view: AnalysisView): string {
  if (view === 'surveyor') return row.mobile || '—';
  if (view === 'ward') return row.assembly || '—';
  if (view === 'date') return `${row.surveyors} surveyor(s)`;
  if (view === 'booth') return [row.assembly, row.ward].filter(Boolean).join(' · ') || '—';
  return row.assembly || '—';
}

export function showSurveyorsMetric(view: AnalysisView): boolean {
  return view === 'ward' || view === 'date' || view === 'booth';
}

export const MAP_FILTERS = [
  { key: 'date', label: 'Date wise' },
  { key: 'surveyor', label: 'Surveyor wise' },
  { key: 'ward', label: 'Ward wise' },
  { key: 'booth', label: 'Booth wise' },
] as const;

export type MapFilterKey = (typeof MAP_FILTERS)[number]['key'];

function istDayKey(iso: string): string {
  const raw = iso.trim();
  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(raw);
  const date = new Date(hasZone ? raw : `${raw.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatIstDay(dayKey: string) {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function mapDateValue(createdAt: string | null | undefined) {
  const raw = createdAt?.trim();
  if (!raw) return 'Unknown date';
  const day = istDayKey(raw);
  return day ? formatIstDay(day) : 'Unknown date';
}

export function mapSurveyorValue(name: string | null | undefined, mobile: string | null | undefined) {
  const surveyor = name?.trim() || 'Unassigned surveyor';
  const team = mobile?.trim() && mobile.trim() !== '-' ? mobile.trim() : '—';
  return `${surveyor} (${team})`;
}

export function mapWardValue(ward: string | null | undefined) {
  return ward?.trim() || 'Unassigned ward';
}

export function mapBoothValue(boothNo: string | null | undefined, boothName: string | null | undefined) {
  const no = (boothNo || '').trim();
  const name = (boothName || '').trim();
  if (no && name) return `${no} - ${name}`;
  return no || name || 'Unknown booth';
}

export function uniqueSorted(values: string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

export function cellForVolunteerRow(
  row: VolunteerAnalysisRow,
  key: string,
  formatLatest: (value: string | null) => string,
): string | number {
  if (key === 'latest') return row.latestDisplay || formatLatest(row.latest);
  const raw = row[key as keyof VolunteerAnalysisRow];
  if (raw === null || raw === undefined) return '';
  return raw as string | number;
}