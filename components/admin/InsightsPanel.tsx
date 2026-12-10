import { useMemo, useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import PieDonutChart from '../PieDonutChart';
import { buildFieldDistribution } from '../../helpers/surveyAnalytics';
import type { SurveyResponseRow } from '../../helpers/fieldRecords';
import { downloadPieChartsAsPdf } from '../../helpers/pieChartPdfExport';

type Props = {
  data: SurveyResponseRow[];
};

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

export default function InsightsPanel({ data }: Props) {
  const genderData = useMemo(
    () => buildFieldDistribution(data, (row) => row.interviewer_gender ?? null),
    [data],
  );
  const casteData = useMemo(
    () => buildFieldDistribution(data, (row) => row.interviewer_caste ?? null),
    [data],
  );
  const educationData = useMemo(
    () => buildFieldDistribution(data, (row) => row.interviewer_education ?? null),
    [data],
  );
  const partyData = useMemo(() => buildPartySlices(data), [data]);

  const totalResponses = data.length;
  const uniqueWards = new Set(data.map((r) => r.gba_ward).filter(Boolean)).size;
  const uniqueSurveyors = new Set(data.map((r) => r.surveyor_name).filter(Boolean)).size;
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

  const [pdfBusy, setPdfBusy] = useState(false);

  const onDownloadPdf = useCallback(async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadPieChartsAsPdf(chartSections, 'insights_pie-charts.pdf', 'Loaded responses');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not export PDF.';
      Alert.alert('Download', message);
    } finally {
      setPdfBusy(false);
    }
  }, [chartSections, pdfBusy]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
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
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: 24 },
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