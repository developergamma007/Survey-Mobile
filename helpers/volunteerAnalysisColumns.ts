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