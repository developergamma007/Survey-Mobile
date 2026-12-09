import axios from 'axios';
import { API_URL } from '../constants/config';
import { serializeColumnFilters, type ColumnFiltersState } from './columnFilters';
import type { MultiFilterValue } from './multiScopeFilter';

export type VolunteerAnalysisRow = {
  id: string;
  name: string;
  mobile: string;
  assembly: string;
  ward: string;
  boothLabel: string;
  surveyorList: string;
  responses: number;
  surveyors: number;
  gpsTagged: number;
  male: number;
  female: number;
  other: number;
  latest: string | null;
  latestDisplay: string;
};

function multiToParams(prefix: 'assembly' | 'ward', value: MultiFilterValue): Record<string, string> {
  return {
    [`${prefix}_mode`]: value.mode,
    [`${prefix}_selected`]: value.mode === 'partial' ? value.selected.join(',') : '',
  };
}

export function buildVolunteerAnalysisParams(query: {
  view: string;
  sort: string;
  limit: number;
  offset: number;
  assemblyFilter: MultiFilterValue;
  wardFilter: MultiFilterValue;
  columnFilters: ColumnFiltersState;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set('view', query.view);
  params.set('sort', query.sort);
  params.set('limit', String(query.limit));
  params.set('offset', String(query.offset));
  const asm = multiToParams('assembly', query.assemblyFilter);
  const ward = multiToParams('ward', query.wardFilter);
  Object.entries({ ...asm, ...ward }).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  const cf = serializeColumnFilters(query.columnFilters);
  if (cf) params.set('column_filters', cf);
  return params;
}

export async function fetchVolunteerAnalysisPage(
  token: string,
  query: {
    view: string;
    sort: string;
    limit: number;
    offset: number;
    assemblyFilter: MultiFilterValue;
    wardFilter: MultiFilterValue;
    columnFilters: ColumnFiltersState;
  },
): Promise<{ items: VolunteerAnalysisRow[]; total: number; limit: number; offset: number }> {
  const params = buildVolunteerAnalysisParams(query);
  const res = await axios.get(`${API_URL}/api/volunteer-analysis?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
}

export async function fetchVolunteerAnalysisColumnValues(
  token: string,
  args: {
    column: string;
    view: string;
    sort: string;
    search: string;
    offset: number;
    limit?: number;
    assemblyFilter: MultiFilterValue;
    wardFilter: MultiFilterValue;
    columnFilters: ColumnFiltersState;
  },
): Promise<{ items: string[]; total: number; limit: number; offset: number }> {
  const params = buildVolunteerAnalysisParams({
    view: args.view,
    sort: args.sort,
    limit: args.limit ?? 30,
    offset: args.offset,
    assemblyFilter: args.assemblyFilter,
    wardFilter: args.wardFilter,
    columnFilters: args.columnFilters,
  });
  params.set('column', args.column);
  params.set('search', args.search);
  params.set('offset', String(args.offset));
  params.set('limit', String(args.limit ?? 30));
  const res = await axios.get(`${API_URL}/api/volunteer-analysis/column-values?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
}