import axios from 'axios';
import { API_URL } from '../constants/config';
import { buildFieldRecordsFilterParams } from './columnFiltersApi';
import type { ColumnFiltersState } from './columnFilters';
import {
  FIELD_RECORDS_UNASSIGNED_ASSEMBLY,
  FIELD_RECORDS_UNASSIGNED_WARD,
} from './fieldRecordsFilter';
import type { SurveyResponseRow } from './fieldRecords';

export type PaginatedSurveys = {
  items: SurveyResponseRow[];
  total: number;
  limit: number;
  offset: number;
  scoped_total: number;
  unassigned_assembly_count: number;
  unassigned_ward_count: number;
};

export function normalizePaginatedSurveys(
  payload: unknown,
  fallbackLimit = 50,
  fallbackOffset = 0,
): PaginatedSurveys {
  if (Array.isArray(payload)) {
    const items = payload as SurveyResponseRow[];
    return {
      items,
      total: items.length,
      limit: items.length || fallbackLimit,
      offset: fallbackOffset,
      scoped_total: items.length,
      unassigned_assembly_count: 0,
      unassigned_ward_count: 0,
    };
  }
  if (payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    const items = Array.isArray(p.items) ? (p.items as SurveyResponseRow[]) : [];
    return {
      items,
      total: typeof p.total === 'number' ? p.total : items.length,
      limit: typeof p.limit === 'number' ? p.limit : fallbackLimit,
      offset: typeof p.offset === 'number' ? p.offset : fallbackOffset,
      scoped_total: typeof p.scoped_total === 'number' ? p.scoped_total : items.length,
      unassigned_assembly_count:
        typeof p.unassigned_assembly_count === 'number' ? p.unassigned_assembly_count : 0,
      unassigned_ward_count:
        typeof p.unassigned_ward_count === 'number' ? p.unassigned_ward_count : 0,
    };
  }
  return {
    items: [],
    total: 0,
    limit: fallbackLimit,
    offset: fallbackOffset,
    scoped_total: 0,
    unassigned_assembly_count: 0,
    unassigned_ward_count: 0,
  };
}

export function wardSelectionToApi(selectedWard: string): { ward_mode: string; ward_selected: string } {
  if (!selectedWard) {
    return { ward_mode: 'all', ward_selected: '' };
  }
  return { ward_mode: 'partial', ward_selected: selectedWard };
}

export type FetchResponsesOptions = {
  selectedWard?: string;
  reviewStatus?: string;
  durMin?: string;
  durMax?: string;
  columnFilters?: ColumnFiltersState;
  limit?: number;
  offset?: number;
  /** Full export / Insights bundle */
  all?: boolean;
  /** Lighter payload for Insights + Volunteer (omit audio). Do not use for CSV export. */
  slim?: boolean;
  recordSet?: 'active' | 'deleted' | 'insights';
};

export async function fetchSurveyResponsesPage(
  token: string,
  options: FetchResponsesOptions,
): Promise<PaginatedSurveys> {
  const params = buildFieldRecordsFilterParams({
    selectedWard: options.selectedWard,
    reviewStatus: options.reviewStatus,
    durMin: options.durMin,
    durMax: options.durMax,
    columnFilters: options.columnFilters,
  });
  if (options.all) {
    params.set('all', '1');
  }
  if (options.slim) {
    params.set('slim', '1');
  }
  if (options.recordSet && options.recordSet !== 'active') {
    params.set('record_set', options.recordSet);
  }
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  if (!options.all) {
    params.set('limit', String(limit));
    params.set('offset', String(offset));
  }
  const res = await axios.get(`${API_URL}/api/responses?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return normalizePaginatedSurveys(res.data, limit, offset);
}

/** Full rows for export (includes audio metadata). */
export async function fetchAllSurveyResponsesForExport(
  token: string,
  selectedWard = '',
): Promise<SurveyResponseRow[]> {
  const page = await fetchSurveyResponsesPage(token, {
    selectedWard,
    all: true,
    slim: false,
  });
  return page.items;
}

/** Insights / Volunteer analysis — faster `slim=1` bundle. */
export async function fetchAllSurveyResponsesForAnalytics(
  token: string,
  recordSet: 'active' | 'insights' = 'active',
): Promise<SurveyResponseRow[]> {
  const page = await fetchSurveyResponsesPage(token, {
    all: true,
    slim: true,
    recordSet,
  });
  return page.items;
}

/** @deprecated Prefer fetchAllSurveyResponsesForAnalytics or fetchAllSurveyResponsesForExport */
export async function fetchAllSurveyResponses(
  token: string,
  selectedWard = '',
  options?: { slim?: boolean },
): Promise<SurveyResponseRow[]> {
  if (options?.slim) {
    return fetchAllSurveyResponsesForAnalytics(token);
  }
  return fetchAllSurveyResponsesForExport(token, selectedWard);
}

export { FIELD_RECORDS_UNASSIGNED_ASSEMBLY, FIELD_RECORDS_UNASSIGNED_WARD };