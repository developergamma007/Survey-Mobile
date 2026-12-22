import axios from 'axios';
import { API_URL } from '../constants/config';
import { serializeColumnFilters, type ColumnFiltersState } from './columnFilters';
import { wardSelectionToApi } from './responsesApi';

export type ColumnValuesPage = {
  items: string[];
  total: number;
  limit: number;
  offset: number;
};

function parseDurationInput(raw: string | undefined): number | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  const n = parseFloat(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return trimmed.includes('.') ? n : n * 60;
}

export function buildFieldRecordsFilterParams(options: {
  selectedWard?: string;
  reviewStatus?: string;
  durMin?: string;
  durMax?: string;
  columnFilters?: ColumnFiltersState;
  recordSet?: 'active' | 'deleted' | 'insights';
}): URLSearchParams {
  const ward = wardSelectionToApi(options.selectedWard ?? '');
  const params = new URLSearchParams();
  params.set('ward_mode', ward.ward_mode);
  if (ward.ward_selected) params.set('ward_selected', ward.ward_selected);
  const review = (options.reviewStatus || 'all').trim();
  if (review !== 'all') params.set('review_status', review);
  const dMin = parseDurationInput(options.durMin);
  const dMax = parseDurationInput(options.durMax);
  if (dMin != null) params.set('dur_min', String(dMin));
  if (dMax != null) params.set('dur_max', String(dMax));
  const cf = serializeColumnFilters(options.columnFilters);
  if (cf) params.set('column_filters', cf);
  if (options.recordSet && options.recordSet !== 'active') {
    params.set('record_set', options.recordSet);
  }
  return params;
}

export async function fetchFieldRecordsColumnValues(
  token: string,
  args: {
    column: string;
    search: string;
    offset: number;
    limit?: number;
    selectedWard?: string;
    reviewStatus?: string;
    durMin?: string;
    durMax?: string;
    columnFilters: ColumnFiltersState;
    recordSet?: 'active' | 'deleted' | 'insights';
  },
): Promise<ColumnValuesPage> {
  const params = buildFieldRecordsFilterParams(args);
  params.set('column', args.column);
  params.set('search', args.search);
  params.set('offset', String(args.offset));
  params.set('limit', String(args.limit ?? 30));
  const res = await axios.get(`${API_URL}/api/field-records/column-values?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data as ColumnValuesPage;
}