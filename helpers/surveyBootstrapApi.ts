import axios from 'axios';
import { API_URL } from '../constants/config';
import type { SurveyFieldConfig } from './surveyApi';
import { cacheBootstrap, loadCachedBootstrap } from './surveyScopeCache';

export type SurveyBootstrapWard = {
  id: number;
  ward_name_en: string | null;
  assembly_no: number | null;
};

export type SurveyBootstrapAssembly = {
  assembly_no: number;
  assembly_name_en: string | null;
};

export type SurveyBootstrapBooth = {
  id: number;
  ward_id: number;
  booth_no: string;
  booth_add_en: string;
};

export type SurveyBootstrapQuestion = {
  id: number;
  text: string;
  options: string;
  sort_order?: number | null;
};

export type SurveyBootstrapPayload = {
  ward: SurveyBootstrapWard | null;
  assembly: SurveyBootstrapAssembly | null;
  booths: SurveyBootstrapBooth[];
  form_config: SurveyFieldConfig & { resolvedFrom?: string | null };
  questions: SurveyBootstrapQuestion[];
};

export async function fetchSurveyBootstrap(wardLink: string): Promise<SurveyBootstrapPayload> {
  try {
    const res = await axios.get<SurveyBootstrapPayload>(`${API_URL}/api/survey-bootstrap`, {
      params: { ward: wardLink },
      timeout: 60000,
    });
    await cacheBootstrap(wardLink, res.data);
    return res.data;
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 403) {
      const detail = axios.isAxiosError(error) ? error.response?.data?.detail : undefined;
      throw new Error(typeof detail === "string" && detail.trim() ? detail : "This survey form link is disabled.");
    }
    const cached = await loadCachedBootstrap(wardLink);
    if (cached) return cached;
    throw error;
  }
}