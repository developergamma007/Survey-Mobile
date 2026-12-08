import axios from 'axios';
import { API_URL } from '../constants/config';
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

export function wardSelectionToApi(selectedWard: string): { ward_mode: string; ward_selected: string } {
  if (!selectedWard) {
    return { ward_mode: 'all', ward_selected: '' };
  }
  return { ward_mode: 'partial', ward_selected: selectedWard };
}

export async function fetchSurveyResponsesPage(
  token: string,
  options: {
    selectedWard?: string;
    reviewStatus?: string;
    limit?: number;
    offset?: number;
    all?: boolean;
  },
): Promise<PaginatedSurveys> {
  const ward = wardSelectionToApi(options.selectedWard ?? '');
  const params = new URLSearchParams();
  params.set('ward_mode', ward.ward_mode);
  if (ward.ward_selected) params.set('ward_selected', ward.ward_selected);
  const review = (options.reviewStatus || 'all').trim();
  if (review !== 'all') params.set('review_status', review);
  if (options.all) {
    params.set('all', '1');
  } else {
    params.set('limit', String(options.limit ?? 50));
    params.set('offset', String(options.offset ?? 0));
  }
  const res = await axios.get(`${API_URL}/api/responses?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data as PaginatedSurveys;
}

export async function fetchAllSurveyResponses(token: string, selectedWard = ''): Promise<SurveyResponseRow[]> {
  const page = await fetchSurveyResponsesPage(token, { selectedWard, all: true });
  return page.items;
}

export { FIELD_RECORDS_UNASSIGNED_ASSEMBLY, FIELD_RECORDS_UNASSIGNED_WARD };