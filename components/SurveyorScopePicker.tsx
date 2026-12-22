import { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import axios from 'axios';
import { API_URL } from '../constants/config';
import { premium } from '../constants/premiumTheme';
import CustomDropdown from './CustomDropdown';
import type { SurveyorFieldScope } from '../helpers/surveyorScope';
import {
  cacheAssemblies,
  cacheWards,
  loadCachedAssemblies,
  loadCachedWards,
} from '../helpers/surveyScopeCache';

type AssemblyRow = { assembly_no: number; assembly_name_en: string | null };
type WardRow = { id: number; ward_name_en: string; ward_name_local?: string | null; assembly_no?: number | null };

type Props = {
  value: SurveyorFieldScope | null;
  onChange: (scope: SurveyorFieldScope | null) => void;
};

export default function SurveyorScopePicker({ value, onChange }: Props) {
  const [assemblies, setAssemblies] = useState<AssemblyRow[]>([]);
  const [wards, setWards] = useState<WardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assemblyNo, setAssemblyNo] = useState(value?.assemblyNo || 0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      axios.get(`${API_URL}/api/assemblies`),
      axios.get(`${API_URL}/api/wards`),
    ])
      .then(async ([assemblyRes, wardRes]) => {
        if (cancelled) return;
        const nextAssemblies = Array.isArray(assemblyRes.data) ? assemblyRes.data : [];
        const nextWards = Array.isArray(wardRes.data) ? wardRes.data : [];
        setAssemblies(nextAssemblies);
        setWards(nextWards);
        setError(null);
        await cacheAssemblies(nextAssemblies);
        await cacheWards(nextWards);
      })
      .catch(async () => {
        if (cancelled) return;
        const [cachedAssemblies, cachedWards] = await Promise.all([
          loadCachedAssemblies(),
          loadCachedWards(),
        ]);
        if (cachedAssemblies.length || cachedWards.length) {
          setAssemblies(cachedAssemblies);
          setWards(cachedWards);
          setError(null);
          return;
        }
        setError('Could not load assemblies and wards. Check your connection.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (value?.assemblyNo) setAssemblyNo(value.assemblyNo);
  }, [value?.assemblyNo]);

  const assemblyOptions = useMemo(
    () =>
      assemblies
        .slice()
        .sort((a, b) => a.assembly_no - b.assembly_no)
        .map((row) => ({
          id: row.assembly_no,
          label: row.assembly_name_en?.trim() || `Assembly ${row.assembly_no}`,
          searchText: String(row.assembly_no),
        })),
    [assemblies],
  );

  const wardsInAssembly = useMemo(
    () => wards.filter((ward) => ward.assembly_no === assemblyNo),
    [wards, assemblyNo],
  );

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={premium.login.emeraldDark} />
        <Text style={styles.loadingText}>Loading assemblies and wards…</Text>
      </View>
    );
  }

  return (
    <View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <CustomDropdown
        label="Assembly"
        placeholder="Select assembly"
        search
        searchPlaceholder="Search assembly or number…"
        options={assemblyOptions}
        value={assemblyNo || ''}
        onChange={(next) => {
          const nextNo = Number(next);
          setAssemblyNo(nextNo);
          onChange(null);
        }}
      />
      <CustomDropdown
        label="Ward"
        placeholder={assemblyNo ? 'Select ward in this assembly' : 'Select assembly first'}
        disabled={!assemblyNo}
        search
        searchPlaceholder="Search ward…"
        options={wardsInAssembly.map((ward) => ({
          id: ward.id,
          label: ward.ward_name_en,
          subLabel: ward.ward_name_local || undefined,
        }))}
        value={value?.wardId || ''}
        onChange={(next) => {
          const ward = wardsInAssembly.find((row) => row.id === Number(next));
          if (!ward) {
            onChange(null);
            return;
          }
          const assembly = assemblies.find((row) => row.assembly_no === (ward.assembly_no ?? assemblyNo));
          onChange({
            assemblyNo: ward.assembly_no ?? assemblyNo,
            assemblyName: assembly?.assembly_name_en?.trim() || `Assembly ${ward.assembly_no ?? assemblyNo}`,
            wardId: ward.id,
            wardName: ward.ward_name_en,
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', paddingVertical: 12, gap: 8 },
  loadingText: { fontSize: 12, color: premium.textMuted },
  error: { color: '#B91C1C', fontSize: 12, marginBottom: 8 },
});
