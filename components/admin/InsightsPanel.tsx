import { useMemo, useState, useCallback, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import { API_URL } from '../../constants/config';
import PieDonutChart from '../PieDonutChart';
import CustomDropdown, { type DropdownOption } from '../CustomDropdown';
import { buildFieldDistribution } from '../../helpers/surveyAnalytics';
import type { SurveyResponseRow } from '../../helpers/fieldRecords';
import { downloadPieChartsAsPdf } from '../../helpers/pieChartPdfExport';
import type { SurveyorProfile } from '../../helpers/surveyorSession';
import {
  isAssemblyScopedAdmin,
  lockedAssemblyLabel,
  matchesLockedAssemblyName,
} from '../../helpers/adminAssemblyScope';
import {
  buildWardToAssemblyMap,
  effectiveAssembly,
  type AssemblyRef,
  type WardAssemblyRef,
} from '../../helpers/surveyAssembly';

type Props = {
  data: SurveyResponseRow[];
  adminProfile?: SurveyorProfile | null;
};

const ALL = '__all__';
const UNASSIGNED = '__unassigned__';

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statTextWrap}>
        <Text style={styles.statLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.statValue} numberOfLines={2}>
          {value}
        </Text>
      </View>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Ionicons name={icon} size={16} color="#fff" />
      </View>
    </View>
  );
}

function buildPartySlices(data: SurveyResponseRow[]) {
  const counts: Record<string, number> = {};
  data.forEach((r) => {
    [r.q1, r.q2, r.q3, r.q4].forEach((party) => {
      if (!party?.trim()) return;
      const key = party.trim();
      const name = key.charAt(0).toUpperCase() + key.slice(1);
      counts[name] = (counts[name] || 0) + 1;
    });
  });
  const sorted = Object.entries(counts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  if (sorted.length <= 8) return sorted;
  const head = sorted.slice(0, 7);
  const rest = sorted.slice(7).reduce((s, x) => s + x.value, 0);
  if (rest > 0) head.push({ name: 'Other', value: rest });
  return head;
}

export default function InsightsPanel({ data, adminProfile }: Props) {
  const [assembly, setAssembly] = useState(ALL);
  const [ward, setWard] = useState(ALL);
  const [wardToAssembly, setWardToAssembly] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    let active = true;
    Promise.all([
      axios.get(`${API_URL}/api/wards`),
      axios.get(`${API_URL}/api/assemblies`),
    ])
      .then(([wardsRes, assembliesRes]) => {
        if (!active) return;
        const wards = Array.isArray(wardsRes.data) ? (wardsRes.data as WardAssemblyRef[]) : [];
        const assemblies = Array.isArray(assembliesRes.data) ? (assembliesRes.data as AssemblyRef[]) : [];
        setWardToAssembly(buildWardToAssemblyMap(wards, assemblies));
      })
      .catch(() => {
        if (active) setWardToAssembly(new Map());
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const lockLabel = lockedAssemblyLabel(adminProfile);
    if (lockLabel) {
      setAssembly(lockLabel);
      setWard(ALL);
    }
  }, [adminProfile]);

  const assemblyForRow = useCallback(
    (row: SurveyResponseRow) => effectiveAssembly(row, wardToAssembly),
    [wardToAssembly],
  );

  const assemblyOptions = useMemo<DropdownOption[]>(() => {
    let names = Array.from(new Set(data.map((row) => assemblyForRow(row)).filter(Boolean)));
    const lockLabel = lockedAssemblyLabel(adminProfile);
    if (lockLabel) {
      names = names.filter((name) => matchesLockedAssemblyName(name, adminProfile));
    }
    return [
      ...(!isAssemblyScopedAdmin(adminProfile)
        ? [{ id: ALL, label: `All Assemblies (${data.length})` }]
        : []),
      ...names.sort().map((name) => ({
        id: name,
        label: `${name} (${data.filter((row) => assemblyForRow(row) === name).length})`,
      })),
      ...(!isAssemblyScopedAdmin(adminProfile) && data.some((row) => !assemblyForRow(row))
        ? [{ id: UNASSIGNED, label: 'Unassigned Assembly' }]
        : []),
    ];
  }, [data, assemblyForRow, adminProfile]);

  const assemblyScoped = useMemo(() => {
    if (assembly === ALL) return data;
    if (assembly === UNASSIGNED) return data.filter((row) => !assemblyForRow(row));
    return data.filter((row) => assemblyForRow(row) === assembly);
  }, [data, assembly, assemblyForRow]);

  const wardOptions = useMemo<DropdownOption[]>(() => {
    const names = Array.from(new Set(assemblyScoped.map((row) => row.gba_ward?.trim()).filter(Boolean))) as string[];
    return [
      { id: ALL, label: `All Wards (${assemblyScoped.length})` },
      ...names.sort().map((name) => ({
        id: name,
        label: `${name} (${assemblyScoped.filter((row) => row.gba_ward?.trim() === name).length})`,
      })),
      ...(assemblyScoped.some((row) => !row.gba_ward?.trim())
        ? [{ id: UNASSIGNED, label: 'Unassigned Ward' }]
        : []),
    ];
  }, [assemblyScoped]);

  const filteredData = useMemo(() => {
    if (ward === ALL) return assemblyScoped;
    if (ward === UNASSIGNED) return assemblyScoped.filter((row) => !row.gba_ward?.trim());
    return assemblyScoped.filter((row) => row.gba_ward?.trim() === ward);
  }, [assemblyScoped, ward]);

  const genderData = useMemo(
    () => buildFieldDistribution(filteredData, (row) => row.interviewer_gender ?? null),
    [filteredData],
  );
  const casteData = useMemo(
    () => buildFieldDistribution(filteredData, (row) => row.interviewer_caste ?? null),
    [filteredData],
  );
  const educationData = useMemo(
    () => buildFieldDistribution(filteredData, (row) => row.interviewer_education ?? null),
    [filteredData],
  );
  const partyData = useMemo(() => buildPartySlices(filteredData), [filteredData]);

  const totalResponses = filteredData.length;
  const uniqueWards = new Set(filteredData.map((r) => r.gba_ward).filter(Boolean)).size;
  const uniqueSurveyors = new Set(filteredData.map((r) => r.surveyor_name).filter(Boolean)).size;
  const topAnswer =
    [...genderData, ...casteData, ...partyData].sort((a, b) => b.value - a.value)[0]?.name ?? 'N/A';

  const chartSections = useMemo(
    () =>
      [
        { title: 'Gender', data: genderData },
        { title: 'Caste', data: casteData },
        { title: 'Education', data: educationData },
        { title: 'Party preferences (Q1–Q4)', data: partyData },
      ].filter((s) => s.data.length > 0),
    [genderData, casteData, educationData, partyData],
  );

  const scopeLabel = useMemo(() => {
    const assemblyLabel = assembly === ALL ? 'All assemblies' : assembly === UNASSIGNED ? 'Unassigned assembly' : assembly;
    const wardLabel = ward === ALL ? 'All wards' : ward === UNASSIGNED ? 'Unassigned ward' : ward;
    return `${assemblyLabel} · ${wardLabel}`;
  }, [assembly, ward]);

  const [pdfBusy, setPdfBusy] = useState(false);

  const onDownloadPdf = useCallback(async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadPieChartsAsPdf(chartSections, 'insights_pie-charts.pdf', scopeLabel);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not export PDF.';
      Alert.alert('Download', message);
    } finally {
      setPdfBusy(false);
    }
  }, [chartSections, pdfBusy, scopeLabel]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator
    >
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Insights</Text>
          <Text style={styles.sub}>Demographics and party trends for loaded responses.</Text>
        </View>
        {chartSections.length > 0 ? (
          <Pressable
            style={({ pressed }) => [styles.pdfBtn, pressed && styles.pdfBtnPressed]}
            onPress={() => void onDownloadPdf()}
            disabled={pdfBusy}
          >
            {pdfBusy ? (
              <ActivityIndicator size="small" color="#4338CA" />
            ) : (
              <>
                <Ionicons name="download-outline" size={14} color="#4338CA" />
                <Text style={styles.pdfBtnText}>PDF</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>

      <View style={styles.scopeCard}>
        <Text style={styles.scopeTitle}>Insights scope</Text>
        <Text style={styles.scopeSub}>Assembly and ward filters apply to every chart below.</Text>
        <CustomDropdown
          label="Assembly"
          value={assembly}
          onChange={(value) => {
            setAssembly(String(value));
            setWard(ALL);
          }}
          placeholder="All Assemblies"
          options={assemblyOptions}
          disabled={isAssemblyScopedAdmin(adminProfile)}
          search
          searchPlaceholder="Search assemblies…"
        />
        <CustomDropdown
          label="Ward"
          value={ward}
          onChange={(value) => setWard(String(value))}
          placeholder="All Wards"
          options={wardOptions}
          disabled={wardOptions.length <= 1}
          search
          searchPlaceholder="Search wards…"
        />
      </View>

      <View style={styles.statsGrid}>
        <StatCard icon="people-outline" label="Total Responses" value={totalResponses} color="#3B82F6" />
        <StatCard icon="location-outline" label="Unique Wards" value={uniqueWards} color="#10B981" />
        <StatCard icon="pulse-outline" label="Active Surveyors" value={uniqueSurveyors} color="#F59E0B" />
        <StatCard icon="bar-chart-outline" label="Top Answer" value={topAnswer} color="#8B5CF6" />
      </View>

      {genderData.length > 0 ? <PieDonutChart title="Gender" data={genderData} /> : null}
      {casteData.length > 0 ? <PieDonutChart title="Caste" data={casteData} /> : null}
      {educationData.length > 0 ? <PieDonutChart title="Education" data={educationData} /> : null}
      {partyData.length > 0 ? (
        <PieDonutChart title="Party preferences (Q1–Q4)" data={partyData} />
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No chart data for this selection.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 2 },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
    minWidth: 64,
    justifyContent: 'center',
  },
  pdfBtnPressed: { opacity: 0.85 },
  pdfBtnText: { fontSize: 11, fontWeight: '800', color: '#4338CA' },
  heading: { fontSize: 16, fontWeight: '900', color: premium.text, marginBottom: 2 },
  sub: { fontSize: 11, color: premium.textMuted, marginBottom: 10, lineHeight: 16 },
  scopeCard: {
    backgroundColor: '#EEF2FF',
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    padding: 12,
    marginBottom: 10,
  },
  scopeTitle: { fontSize: 13, fontWeight: '800', color: premium.text, marginBottom: 2 },
  scopeSub: { fontSize: 11, color: premium.textMuted, marginBottom: 8, lineHeight: 16 },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 12,
    gap: 8,
  },
  statTextWrap: { flex: 1, minWidth: 0 },
  statLabel: { fontSize: 10, fontWeight: '600', color: premium.textMuted },
  statValue: { fontSize: 15, fontWeight: '900', color: premium.text, marginTop: 2 },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 24,
    alignItems: 'center',
  },
  emptyText: { color: premium.textMuted, fontSize: 14 },
});
