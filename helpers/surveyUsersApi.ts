import axios from 'axios';
import { API_URL } from '../constants/config';

export type SurveyUserRow = {
  id: number;
  username: string;
  display_name: string;
  mobile: string;
  created_at: string;
  disabled: boolean;
};

export type PaginatedSurveyUsers = {
  items: SurveyUserRow[];
  total: number;
  limit: number;
  offset: number;
};

export async function fetchSurveyUsersPage(
  token: string,
  options: { limit?: number; offset?: number; q?: string; sort?: string; all?: boolean },
): Promise<PaginatedSurveyUsers> {
  const params = new URLSearchParams();
  if (options.all) {
    params.set('all', '1');
  } else {
    params.set('limit', String(options.limit ?? 50));
    params.set('offset', String(options.offset ?? 0));
  }
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.sort) params.set('sort', options.sort);
  const res = await axios.get(`${API_URL}/api/survey-users?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data as PaginatedSurveyUsers;
}

export async function patchSurveyUser(
  token: string,
  userId: number,
  body: { disabled: boolean },
): Promise<void> {
  const res = await axios.patch(`${API_URL}/api/survey-users/${userId}`, body, {
    headers: { Authorization: `Bearer ${token}` },
    validateStatus: () => true,
  });
  if (res.status !== 200) throw new Error('Failed to update user');
}

export async function deleteSurveyUser(token: string, userId: number): Promise<void> {
  const res = await axios.delete(`${API_URL}/api/survey-users/${userId}`, {
    headers: { Authorization: `Bearer ${token}` },
    validateStatus: () => true,
  });
  if (res.status !== 200) throw new Error('Failed to delete user');
}