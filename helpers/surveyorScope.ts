import * as SecureStore from 'expo-secure-store';

const SCOPE_KEY = 'surveyor_field_scope';

export type SurveyorFieldScope = {
  assemblyNo: number;
  assemblyName: string;
  wardId: number;
  wardName: string;
};

export async function loadSurveyorFieldScope(): Promise<SurveyorFieldScope | null> {
  const raw = await SecureStore.getItemAsync(SCOPE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SurveyorFieldScope;
    if (!parsed?.assemblyNo || !parsed?.wardId || !parsed?.wardName?.trim()) return null;
    return {
      assemblyNo: Number(parsed.assemblyNo),
      assemblyName: String(parsed.assemblyName || '').trim() || `Assembly ${parsed.assemblyNo}`,
      wardId: Number(parsed.wardId),
      wardName: String(parsed.wardName).trim(),
    };
  } catch {
    return null;
  }
}

export async function saveSurveyorFieldScope(scope: SurveyorFieldScope): Promise<void> {
  await SecureStore.setItemAsync(SCOPE_KEY, JSON.stringify(scope));
}

export async function clearSurveyorFieldScope(): Promise<void> {
  await SecureStore.deleteItemAsync(SCOPE_KEY);
}
