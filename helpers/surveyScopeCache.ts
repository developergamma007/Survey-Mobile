import * as FileSystem from 'expo-file-system/legacy';
import type { SurveyFieldConfig } from './surveyFieldConfig';
import type { SurveyBootstrapPayload } from './surveyBootstrapApi';

export type CachedWard = {
  id: number;
  ward_name_en: string;
  ward_name_local?: string;
  assembly_no?: number | null;
};

export type CachedAssembly = {
  assembly_no: number;
  assembly_name_en: string | null;
};

export type CachedBooth = {
  id: number;
  booth_no: string;
  booth_add_en: string;
  booth_add_local?: string | null;
  ward_id: number;
};

export type CachedQuestion = {
  id: number;
  text: string;
  options: string;
  sort_order?: number | null;
};

export type CachedEntrySummaryRow = {
  sno: number;
  booth_no: string;
  booth_name: string;
  entries: number;
  last_entry_at?: string | null;
};

type SurveyCache = {
  wards?: CachedWard[];
  assemblies?: CachedAssembly[];
  boothsByWardId?: Record<string, CachedBooth[]>;
  questionsByWardName?: Record<string, CachedQuestion[]>;
  fieldConfigByKey?: Record<string, SurveyFieldConfig>;
  bootstrapByWard?: Record<string, SurveyBootstrapPayload>;
  entryCount?: number;
  entrySummary?: CachedEntrySummaryRow[];
};

const CACHE_FILE = `${FileSystem.documentDirectory}pulse_sync_survey_cache.json`;

async function readCache(): Promise<SurveyCache> {
  try {
    const info = await FileSystem.getInfoAsync(CACHE_FILE);
    if (!info.exists) return {};
    const parsed = JSON.parse(await FileSystem.readAsStringAsync(CACHE_FILE)) as SurveyCache;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeCache(next: SurveyCache): Promise<void> {
  await FileSystem.writeAsStringAsync(CACHE_FILE, JSON.stringify(next));
}

async function patchCache(patch: Partial<SurveyCache>): Promise<void> {
  const current = await readCache();
  await writeCache({ ...current, ...patch });
}

export function fieldConfigCacheKey(assemblyNo?: number | null, wardId?: number | null): string {
  return `${assemblyNo || 0}:${wardId || 0}`;
}

export async function cacheWards(wards: CachedWard[]): Promise<void> {
  await patchCache({ wards });
}

export async function loadCachedWards(): Promise<CachedWard[]> {
  return (await readCache()).wards ?? [];
}

export async function cacheAssemblies(assemblies: CachedAssembly[]): Promise<void> {
  await patchCache({ assemblies });
}

export async function loadCachedAssemblies(): Promise<CachedAssembly[]> {
  return (await readCache()).assemblies ?? [];
}

export async function cacheBooths(wardId: number, booths: CachedBooth[]): Promise<void> {
  const current = await readCache();
  await writeCache({
    ...current,
    boothsByWardId: { ...(current.boothsByWardId ?? {}), [String(wardId)]: booths },
  });
}

export async function loadCachedBooths(wardId: number): Promise<CachedBooth[]> {
  return (await readCache()).boothsByWardId?.[String(wardId)] ?? [];
}

export async function cacheQuestions(wardName: string, questions: CachedQuestion[]): Promise<void> {
  const current = await readCache();
  await writeCache({
    ...current,
    questionsByWardName: { ...(current.questionsByWardName ?? {}), [wardName]: questions },
  });
}

export async function loadCachedQuestions(wardName: string): Promise<CachedQuestion[]> {
  return (await readCache()).questionsByWardName?.[wardName] ?? [];
}

export async function cacheFieldConfig(
  assemblyNo: number | null | undefined,
  wardId: number | null | undefined,
  config: SurveyFieldConfig,
): Promise<void> {
  const current = await readCache();
  await writeCache({
    ...current,
    fieldConfigByKey: {
      ...(current.fieldConfigByKey ?? {}),
      [fieldConfigCacheKey(assemblyNo, wardId)]: config,
    },
  });
}

export async function loadCachedFieldConfig(
  assemblyNo?: number | null,
  wardId?: number | null,
): Promise<SurveyFieldConfig | null> {
  const cache = await readCache();
  return (
    cache.fieldConfigByKey?.[fieldConfigCacheKey(assemblyNo, wardId)] ??
    cache.fieldConfigByKey?.[fieldConfigCacheKey()] ??
    null
  );
}

export async function cacheBootstrap(wardLink: string, payload: SurveyBootstrapPayload): Promise<void> {
  const current = await readCache();
  await writeCache({
    ...current,
    bootstrapByWard: { ...(current.bootstrapByWard ?? {}), [wardLink]: payload },
  });
}

export async function loadCachedBootstrap(wardLink: string): Promise<SurveyBootstrapPayload | null> {
  return (await readCache()).bootstrapByWard?.[wardLink] ?? null;
}

export async function cacheEntryProgress(
  entryCount: number | null,
  rows: CachedEntrySummaryRow[],
): Promise<void> {
  await patchCache({
    ...(entryCount === null ? {} : { entryCount }),
    entrySummary: rows,
  });
}

export async function loadCachedEntryProgress(): Promise<{
  entryCount: number | null;
  rows: CachedEntrySummaryRow[];
}> {
  const cache = await readCache();
  return {
    entryCount: typeof cache.entryCount === 'number' ? cache.entryCount : null,
    rows: Array.isArray(cache.entrySummary) ? cache.entrySummary : [],
  };
}
