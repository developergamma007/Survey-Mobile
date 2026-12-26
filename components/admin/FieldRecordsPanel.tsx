import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Pressable,
  Alert,
  Linking,
  TextInput,
} from 'react-native';
import axios from 'axios';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { API_URL } from '../../constants/config';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import WardFilterSelect from './WardFilterSelect';
import ColumnFilterModal from './ColumnFilterModal';
import ColumnPickerModal from './ColumnPickerModal';
import {
  canBulkMutateFieldRecords,
  canExportFieldRecords,
  canMutateFieldRecords,
  canViewFieldRecordAudio,
} from '../../helpers/adminUsers';
import { filterWardsForAdmin } from '../../helpers/adminAssemblyScope';
import {
  audioCaptureStatusText,
  isFieldSupervisorProfile,
  supervisorCellText,
} from '../../helpers/fieldRecordDisplay';
import { countActiveColumnFilters, type ColumnFiltersState } from '../../helpers/columnFilters';
import FieldRecordAudioPlayer from '../FieldRecordAudioPlayer';
import {
  BASE_RECORD_COLUMNS,
  getRecordCellValue,
  hasGeotag,
  hasSurveyAudio,
  surveyDurationSeconds,
  questionAnswerKey,
  questionColumnLabel,
  type RecordColumn,
  type SurveyResponseRow,
} from '../../helpers/fieldRecords';
import { sortQuestionsByGivenOrder } from '../../helpers/surveyText';
import { exportRecordsCsv } from '../../helpers/surveyAudioExport';
import {
  FIELD_RECORDS_UNASSIGNED_ASSEMBLY,
  FIELD_RECORDS_UNASSIGNED_WARD,
  isFieldRecordsRealWard,
} from '../../helpers/fieldRecordsFilter';
import { fetchSurveyResponsesPage } from '../../helpers/responsesApi';
import TablePagination from './TablePagination';
import * as SecureStore from 'expo-secure-store';

type Ward = { id: number; ward_name_en: string; assembly_no?: number | null };
type ReviewFilter = 'all' | 'approved' | 'rejected' | 'pending';
type WardQuestion = { id: number; text: string; options: string; sort_order?: number | null };

const ALL_WARDS = '';

function FieldRow({ label, value }: { label: string; value: string }) {
  if (!value?.trim()) return null;
  return (
    <View style={styles.fieldRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

type Props = {
  adminProfile?: import('../../helpers/surveyorSession').SurveyorProfile | null;
  deletedOnly?: boolean;
};

const DEFAULT_PAGE_SIZE = 50;

export default function FieldRecordsPanel({ adminProfile, deletedOnly = false }: Props) {
  const recordSet = deletedOnly ? 'deleted' : 'active';
  const supervisorMode = isFieldSupervisorProfile(adminProfile);
  const audioPlayerMode = canViewFieldRecordAudio(adminProfile);
  const canExport = canExportFieldRecords(adminProfile);
  const canMutate = canMutateFieldRecords(adminProfile);
  const canBulkMutate = canBulkMutateFieldRecords(adminProfile);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [wards, setWards] = useState<Ward[]>([]);
  const [selectedWard, setSelectedWard] = useState<string>(ALL_WARDS);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [durMin, setDurMin] = useState('');
  const [durMax, setDurMax] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>({});
  const [filterColumn, setFilterColumn] = useState<RecordColumn | null>(null);
  const [columnPickerOpen, setColumnPickerOpen] = useState(false);
  const [wardQuestions, setWardQuestions] = useState<WardQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [responses, setResponses] = useState<SurveyResponseRow[]>([]);
  const [total, setTotal] = useState(0);
  const [scopedTotal, setScopedTotal] = useState(0);
  const [unassignedAssemblyCount, setUnassignedAssemblyCount] = useState(0);
  const [unassignedWardCount, setUnassignedWardCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    axios
      .get(`${API_URL}/api/wards`)
      .then((res) => {
        if (Array.isArray(res.data)) setWards(res.data);
      })
      .catch(() => setWards([]));
  }, []);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = await SecureStore.getItemAsync('token');
      if (!token) {
        setFetchError('Not signed in');
        return;
      }
      const page = await fetchSurveyResponsesPage(token, {
        selectedWard,
        reviewStatus: reviewFilter,
        durMin,
        durMax,
        columnFilters,
        limit: DEFAULT_PAGE_SIZE,
        offset,
        recordSet,
      });
      setResponses(page.items);
      setTotal(page.total);
      setScopedTotal(page.scoped_total);
      setUnassignedAssemblyCount(page.unassigned_assembly_count);
      setUnassignedWardCount(page.unassigned_ward_count);
    } catch {
      setFetchError('Could not load field records');
    } finally {
      setLoading(false);
    }
  }, [selectedWard, offset, reviewFilter, durMin, durMax, columnFilters, recordSet]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  useEffect(() => {
    setOffset(0);
  }, [selectedWard, reviewFilter, durMin, durMax, columnFilters]);

  const scopedWards = useMemo(
    () => filterWardsForAdmin(wards, adminProfile),
    [wards, adminProfile],
  );

  const activeFilterCount = countActiveColumnFilters(columnFilters);

  useEffect(() => {
    if (!isFieldRecordsRealWard(selectedWard)) {
      setWardQuestions([]);
      return;
    }
    setLoadingQuestions(true);
    axios
      .get(`${API_URL}/api/wards/${encodeURIComponent(selectedWard)}/questions`)
      .then((res) => setWardQuestions(Array.isArray(res.data) ? sortQuestionsByGivenOrder(res.data) : []))
      .catch(() => setWardQuestions([]))
      .finally(() => setLoadingQuestions(false));
  }, [selectedWard]);

  const dynamicColumns: RecordColumn[] = useMemo(() => {
    if (!isFieldRecordsRealWard(selectedWard)) return [];
    return wardQuestions.map((q) => {
      const key = questionAnswerKey(q.text);
      return {
        key,
        label: questionColumnLabel(q.text),
        isDynamic: true,
        legacyKeys: key !== q.text ? [q.text] : [],
      };
    });
  }, [selectedWard, wardQuestions]);

  const baseColumns = useMemo(() => BASE_RECORD_COLUMNS, []);

  const visibleColumns = useMemo(
    () => [...baseColumns, ...dynamicColumns],
    [baseColumns, dynamicColumns],
  );

  const patchReview = async (id: number, review_status: string) => {
    const token = await SecureStore.getItemAsync('token');
    if (!token) return;
    try {
      await axios.patch(
        `${API_URL}/api/responses/${id}/review`,
        { review_status },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setResponses((rows) => rows.map((row) => (row.id === id ? { ...row, review_status } : row)));
    } catch {
      Alert.alert('Review', 'Could not update review status.');
    }
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const reviewSelected = (review_status: 'approved' | 'rejected') => {
    if (!canBulkMutate || selectedIds.size === 0) return;
    const verb = review_status === 'approved' ? 'Approve' : 'Reject';
    Alert.alert(`${verb} records`, `${verb} ${selectedIds.size} selected record(s)?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: verb,
        onPress: async () => {
          const token = await SecureStore.getItemAsync('token');
          if (!token) return;
          try {
            await axios.patch(
              `${API_URL}/api/responses/review-bulk`,
              { ids: Array.from(selectedIds), review_status },
              { headers: { Authorization: `Bearer ${token}` } },
            );
            setSelectedIds(new Set());
            await loadPage();
          } catch {
            Alert.alert(verb, `Could not ${verb.toLowerCase()} selected records.`);
          }
        },
      },
    ]);
  };

  const deleteSelected = () => {
    if (!canBulkMutate || selectedIds.size === 0) return;
    Alert.alert('Delete records', `Move ${selectedIds.size} selected record(s) to Deleted Entries? You can restore them later.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const token = await SecureStore.getItemAsync('token');
          if (!token) return;
          try {
            await axios.delete(`${API_URL}/api/responses`, {
              data: { ids: Array.from(selectedIds) },
              headers: { Authorization: `Bearer ${token}` },
            });
            setSelectedIds(new Set());
            await loadPage();
          } catch {
            Alert.alert('Delete', 'Could not delete selected records.');
          }
        },
      },
    ]);
  };

  const deleteRecord = (id: number) => {
    if (deletedOnly) {
      Alert.alert('Restore record', 'Restore this submission? It will behave like a normal entry again.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: async () => {
            const token = await SecureStore.getItemAsync('token');
            if (!token) return;
            try {
              await axios.post(
                `${API_URL}/api/responses/restore`,
                { ids: [id] },
                { headers: { Authorization: `Bearer ${token}` } },
              );
              await loadPage();
            } catch {
              Alert.alert('Restore', 'Could not restore record.');
            }
          },
        },
      ]);
      return;
    }
    Alert.alert('Delete record', 'Move this submission to Deleted Entries? You can restore it later.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const token = await SecureStore.getItemAsync('token');
          if (!token) return;
          try {
            await axios.delete(`${API_URL}/api/responses`, {
              headers: { Authorization: `Bearer ${token}` },
              data: { ids: [id] },
            });
            await loadPage();
          } catch {
            Alert.alert('Delete', 'Could not delete record.');
          }
        },
      },
    ]);
  };

  const cellDisplayValue = (item: SurveyResponseRow, col: RecordColumn): string => {
    if (supervisorMode) return supervisorCellText(item, col);
    return getRecordCellValue(item, col.key, col.legacyKeys);
  };

  const handleExport = async () => {
    if (total === 0) {
      Alert.alert('No data', 'No records to export for this filter.');
      return;
    }
    setExporting(true);
    try {
      const token = await SecureStore.getItemAsync('token');
      if (!token) return;
      const page = await fetchSurveyResponsesPage(token, {
        selectedWard,
        reviewStatus: reviewFilter,
        durMin,
        durMax,
        columnFilters,
        all: true,
        recordSet,
      });
      const allRows = page.items;
      const slug =
        selectedWard === FIELD_RECORDS_UNASSIGNED_ASSEMBLY
          ? 'unassigned-assembly'
          : selectedWard === FIELD_RECORDS_UNASSIGNED_WARD
            ? 'unassigned-ward'
            : selectedWard
              ? selectedWard.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
              : 'all';
      await exportRecordsCsv(allRows, visibleColumns, `field-records-${slug}.csv`);
    } catch {
      Alert.alert('Export failed', 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const openMaps = useCallback(async (row: SurveyResponseRow) => {
    if (!hasGeotag(row) || row.latitude == null || row.longitude == null) return;
    const lat = row.latitude;
    const lng = row.longitude;
    const googleUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    const geoUrl = `geo:${lat},${lng}?q=${lat},${lng}`;
    for (const url of [geoUrl, googleUrl]) {
      try {
        await Linking.openURL(url);
        return;
      } catch {
        /* try next */
      }
    }
    try {
      await WebBrowser.openBrowserAsync(googleUrl);
    } catch {
      Alert.alert('Could not open maps', `Location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }
  }, []);

  const renderRecord = ({ item }: { item: SurveyResponseRow }) => {
    const isExpanded = expandedId === item.id;
    const voterName = item.interviewer_name || '—';
    const surveyor = item.surveyor_name || '—';
    const ward = item.gba_ward || '—';
    const mobile = item.interviewer_mobile || '—';
    const gender = item.interviewer_gender || '—';
    const dateStr = new Date(item.created_at).toLocaleDateString();
    const audio = hasSurveyAudio(item);
    const geo = hasGeotag(item);

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          {canBulkMutate && !deletedOnly ? (
            <TouchableOpacity
              style={styles.selectBox}
              onPress={() => toggleSelected(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selectedIds.has(item.id) }}
            >
              <Ionicons
                name={selectedIds.has(item.id) ? 'checkbox' : 'square-outline'}
                size={20}
                color={selectedIds.has(item.id) ? '#4338CA' : '#94A3B8'}
              />
            </TouchableOpacity>
          ) : null}
          <View style={styles.cardTitleBlock}>
            <View style={styles.idRow}>
              <Text style={styles.recordId}>#{item.id}</Text>
              <Text style={styles.recordDate}>{dateStr}</Text>
            </View>
            <Text style={styles.voterName} numberOfLines={1}>{voterName}</Text>
            <Text style={styles.metaLine} numberOfLines={1}>Surveyor: {surveyor}</Text>
            <Text style={styles.metaLine} numberOfLines={1}>Ward: {ward}</Text>
            <Text style={styles.metaLine}>{mobile} · {gender}</Text>
          </View>
          <View style={styles.actionCol}>
            {geo ? (
              <Pressable
                style={({ pressed }) => [styles.geoBtn, pressed && styles.geoBtnPressed]}
                onPress={() => openMaps(item)}
                hitSlop={8}
              >
                <Ionicons name="location-outline" size={14} color="#4338CA" />
                <Text style={styles.geoBtnText}>Open</Text>
              </Pressable>
            ) : (
              <Text style={styles.noGeo}>—</Text>
            )}
          </View>
        </View>

        <View style={styles.audioRow}>
          {audioPlayerMode && !supervisorMode ? (
            <FieldRecordAudioPlayer
              surveyId={item.id}
              hasAudio={audio}
              fallbackDurationSec={surveyDurationSeconds(item)}
            />
          ) : (
            <Text
              style={[
                styles.audioStatusText,
                audio ? styles.audioCaptured : styles.audioMissing,
              ]}
            >
              {audioCaptureStatusText(item)}
            </Text>
          )}
        </View>
        {canMutate ? (
          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>
              Review: {(item.review_status || 'pending').toUpperCase()}
            </Text>
            {deletedOnly ? null : (() => {
              const status = (item.review_status || 'pending').toLowerCase();
              const isApproved = status === 'approved';
              const isRejected = status === 'rejected';
              return (
                <>
                  <TouchableOpacity
                    style={[styles.reviewActionBtn, styles.reviewApproveBtn, isApproved && styles.reviewApproveActive]}
                    onPress={() => void patchReview(item.id, 'approved')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.reviewApproveText, isApproved && styles.reviewActionTextActive]}>
                      Approve
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.reviewActionBtn, styles.reviewRejectBtn, isRejected && styles.reviewRejectActive]}
                    onPress={() => void patchReview(item.id, 'rejected')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.reviewRejectText, isRejected && styles.reviewActionTextActive]}>
                      Reject
                    </Text>
                  </TouchableOpacity>
                </>
              );
            })()}
            <TouchableOpacity onPress={() => deleteRecord(item.id)}>
              <Text style={deletedOnly ? styles.reviewApproveText : styles.reviewDelete}>
                {deletedOnly ? 'Restore' : 'Delete'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <TouchableOpacity
          style={styles.expandHint}
          onPress={() => setExpandedId(isExpanded ? null : item.id)}
          activeOpacity={0.7}
        >
          <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={premium.textLight} />
          <Text style={styles.expandHintText}>
            {isExpanded ? 'Hide full record' : 'View full record'}
          </Text>
        </TouchableOpacity>
        {isExpanded && (
          <View style={styles.details}>
            {visibleColumns.map((col) => {
              if (col.key === 'geotag') return null;
              if (col.key === 'audio' && supervisorMode) {
                return (
                  <FieldRow key={col.key} label={col.label} value={audioCaptureStatusText(item)} />
                );
              }
              if (col.key === 'audio' && !audioPlayerMode) {
                return (
                  <FieldRow key={col.key} label={col.label} value={audioCaptureStatusText(item)} />
                );
              }
              if (col.key === 'audio') return null;
              const value = cellDisplayValue(item, col);
              return <FieldRow key={col.key} label={col.label} value={value} />;
            })}
          </View>
        )}
      </View>
    );
  };

  const toolbar = (
    <View style={styles.toolbar}>
      <View style={styles.toolbarRow}>
        <WardFilterSelect
          wards={scopedWards}
          value={selectedWard}
          onChange={setSelectedWard}
          unassignedAssemblyCount={unassignedAssemblyCount}
          unassignedWardCount={unassignedWardCount}
        />
        {canExport ? (
          <View style={styles.exportCol}>
            <View style={styles.exportLabelSpacer} />
            <TouchableOpacity
              style={[styles.exportBtn, exporting && styles.exportBtnDisabled]}
              onPress={() => void handleExport()}
              disabled={exporting}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#4338CA" />
              ) : (
                <>
                  <Ionicons name="download-outline" size={16} color="#4338CA" />
                  <Text style={styles.exportBtnText}>Export</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
      <View style={styles.filterRow}>
        <Text style={styles.filterRowLabel}>Duration (sec)</Text>
        <TextInput
          style={styles.durInput}
          value={durMin}
          onChangeText={setDurMin}
          placeholder="min"
          placeholderTextColor="#94A3B8"
          keyboardType="decimal-pad"
        />
        <Text style={styles.durDash}>–</Text>
        <TextInput
          style={styles.durInput}
          value={durMax}
          onChangeText={setDurMax}
          placeholder="max"
          placeholderTextColor="#94A3B8"
          keyboardType="decimal-pad"
        />
      </View>
      <View style={styles.filterRow}>
        <Text style={styles.filterRowLabel}>Review</Text>
        {(['all', 'approved', 'rejected', 'pending'] as ReviewFilter[]).map((value) => (
          <TouchableOpacity
            key={value}
            style={[styles.reviewChip, reviewFilter === value && styles.reviewChipActive]}
            onPress={() => setReviewFilter(value)}
          >
            <Text style={[styles.reviewChipText, reviewFilter === value && styles.reviewChipTextActive]}>
              {value}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={styles.columnFilterBtn}
          onPress={() => setColumnPickerOpen(true)}
        >
          <Text style={styles.columnFilterBtnText}>Column filters</Text>
        </TouchableOpacity>
        {activeFilterCount > 0 ? (
          <TouchableOpacity onPress={() => setColumnFilters({})} style={styles.clearFilters}>
            <Text style={styles.clearFiltersText}>Clear ({activeFilterCount})</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.countBadge}>
        <Text style={styles.countBadgeText}>{total} matching · {scopedTotal} total</Text>
      </View>
      {canBulkMutate && !deletedOnly && selectedIds.size > 0 ? (
        <View style={styles.bulkRow}>
          <Text style={styles.bulkCount}>{selectedIds.size} selected</Text>
          <TouchableOpacity style={styles.bulkApprove} onPress={() => reviewSelected('approved')}>
            <Text style={styles.bulkApproveText}>Approve</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.bulkReject} onPress={() => reviewSelected('rejected')}>
            <Text style={styles.bulkRejectText}>Reject</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.bulkDelete} onPress={deleteSelected}>
            <Text style={styles.bulkDeleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {fetchError ? <Text style={styles.filterNoteError}>{fetchError}</Text> : null}
      {loadingQuestions && selectedWard ? (
        <Text style={styles.filterNote}>Loading ward question columns…</Text>
      ) : (
        <Text style={styles.filterNote}>
          {!selectedWard
            ? `All wards — ${total} on this page. Select a ward for question columns.`
            : `${selectedWard} — ${dynamicColumns.length} ward question column(s).`}
        </Text>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <ColumnPickerModal
        visible={columnPickerOpen}
        columns={visibleColumns.map((col) => ({
          key: col.key,
          label: col.label,
          activeCount: columnFilters[col.key]?.length,
        }))}
        onClose={() => setColumnPickerOpen(false)}
        onSelect={(col) => {
          const match = visibleColumns.find((item) => item.key === col.key) ?? null;
          setColumnPickerOpen(false);
          setFilterColumn(match);
        }}
      />
      {filterColumn ? (
        <ColumnFilterModal
          visible={Boolean(filterColumn)}
          columnKey={filterColumn.key}
          columnLabel={filterColumn.label}
          selected={columnFilters[filterColumn.key] ?? []}
          onClose={() => setFilterColumn(null)}
          onApply={(values) =>
            setColumnFilters((prev) => {
              const next = { ...prev };
              if (values.length) next[filterColumn.key] = values;
              else delete next[filterColumn.key];
              return next;
            })
          }
          selectedWard={selectedWard}
          reviewStatus={reviewFilter}
          durMin={durMin}
          durMax={durMax}
          columnFilters={columnFilters}
          recordSet={recordSet}
        />
      ) : null}
      {toolbar}
      {loading && responses.length === 0 ? (
        <View style={styles.contentLoader}>
          <ActivityIndicator size="large" color={premium.login.emeraldDark} />
          <Text style={styles.loadingText}>Loading field records…</Text>
        </View>
      ) : (
        <FlatList
          data={responses}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderRecord}
          refreshing={loading}
          onRefresh={() => void loadPage()}
          keyboardShouldPersistTaps="handled"
          style={styles.list}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No records for this filter.</Text>
            </View>
          }
          ListFooterComponent={
            total > 0 ? (
              <TablePagination
                total={total}
                offset={offset}
                pageSize={DEFAULT_PAGE_SIZE}
                onPageChange={setOffset}
              />
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: SCREEN_PADDING, paddingBottom: 48, flexGrow: 1 },
  toolbar: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  toolbarRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  exportCol: { flexShrink: 0 },
  exportLabelSpacer: { height: 16 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 48,
    minWidth: 92,
    backgroundColor: '#EEF2FF',
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: '#E0E7FF',
    paddingHorizontal: 12,
  },
  exportBtnDisabled: { opacity: 0.6 },
  exportBtnText: { fontSize: 12, fontWeight: '800', color: '#4338CA' },
  contentLoader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    padding: SCREEN_PADDING,
  },
  loadingText: { color: premium.textMuted, fontSize: 14 },
  countBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EEF2FF',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E0E7FF',
  },
  countBadgeText: { fontSize: 12, fontWeight: '800', color: '#4338CA' },
  filterNote: { fontSize: 12, color: premium.textMuted, lineHeight: 18 },
  filterNoteError: { fontSize: 12, color: '#DC2626', lineHeight: 18 },
  card: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: premium.border,
  },
  cardTop: { flexDirection: 'row', gap: 10 },
  audioRow: { marginTop: 10 },
  audioStatusText: { fontSize: 13, fontWeight: '800' },
  audioCaptured: { color: '#047857' },
  audioMissing: { color: '#DC2626' },
  reviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  reviewLabel: { fontSize: 11, fontWeight: '700', color: premium.textMuted },
  reviewActionBtn: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reviewApproveBtn: { backgroundColor: 'rgba(255,255,255,0.55)', borderColor: '#86EFAC' },
  reviewApproveActive: { backgroundColor: '#047857', borderColor: '#047857' },
  reviewApproveText: { fontSize: 11, fontWeight: '800', color: '#047857' },
  reviewRejectBtn: { backgroundColor: 'rgba(255,255,255,0.55)', borderColor: '#FCA5A5' },
  reviewRejectActive: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  reviewRejectText: { fontSize: 11, fontWeight: '800', color: '#B91C1C' },
  reviewActionTextActive: { color: '#fff' },
  reviewDelete: { fontSize: 11, fontWeight: '800', color: '#64748B' },
  selectBox: { paddingRight: 8, paddingTop: 2 },
  bulkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: 8,
  },
  bulkCount: { fontSize: 12, fontWeight: '800', color: '#3730A3' },
  bulkApprove: { borderRadius: 8, backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 6 },
  bulkApproveText: { fontSize: 12, fontWeight: '800', color: '#047857' },
  bulkReject: { borderRadius: 8, backgroundColor: '#FFFBEB', paddingHorizontal: 10, paddingVertical: 6 },
  bulkRejectText: { fontSize: 12, fontWeight: '800', color: '#B45309' },
  bulkDelete: { borderRadius: 8, backgroundColor: '#FEF2F2', paddingHorizontal: 10, paddingVertical: 6 },
  bulkDeleteText: { fontSize: 12, fontWeight: '800', color: '#B91C1C' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: 8,
  },
  filterRowLabel: { fontSize: 10, fontWeight: '800', color: '#64748B', marginRight: 4 },
  reviewChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#fff',
  },
  reviewChipActive: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' },
  reviewChipText: { fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'capitalize' },
  reviewChipTextActive: { color: '#4338CA' },
  columnFilterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  columnFilterBtnText: { fontSize: 10, fontWeight: '800', color: '#4338CA' },
  clearFilters: { paddingHorizontal: 8, paddingVertical: 6 },
  clearFiltersText: { fontSize: 10, fontWeight: '800', color: '#DC2626' },
  durInput: {
    width: 56,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    backgroundColor: '#fff',
  },
  durDash: { color: '#64748B', fontWeight: '700' },
  cardTitleBlock: { flex: 1, minWidth: 0 },
  idRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  recordId: { fontSize: 12, fontWeight: '800', color: '#4338CA' },
  recordDate: { fontSize: 11, color: premium.textLight, fontWeight: '600' },
  voterName: { fontSize: 17, fontWeight: '800', color: premium.text, marginBottom: 4 },
  metaLine: { fontSize: 12, color: premium.textMuted, lineHeight: 18 },
  actionCol: { alignItems: 'center', justifyContent: 'flex-start', gap: 8, minWidth: 72 },
  actionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnActive: { backgroundColor: premium.login.emeraldDark, borderColor: premium.login.emeraldDark },
  actionBtnPressed: { opacity: 0.85 },
  silentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  silentText: { fontSize: 9, fontWeight: '800', color: '#94A3B8' },
  geoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#E0E7FF',
    minWidth: 72,
    justifyContent: 'center',
  },
  geoBtnPressed: { opacity: 0.85, backgroundColor: '#E0E7FF' },
  geoBtnText: { fontSize: 10, fontWeight: '800', color: '#4338CA' },
  noGeo: { fontSize: 14, color: '#CBD5E1' },
  expandHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  expandHintText: { fontSize: 12, fontWeight: '600', color: premium.textLight },
  details: { marginTop: 12, gap: 2 },
  fieldRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  fieldLabel: {
    width: '38%',
    fontSize: 10,
    fontWeight: '800',
    color: premium.textLight,
    textTransform: 'uppercase',
  },
  fieldValue: { flex: 1, fontSize: 13, fontWeight: '600', color: premium.text },
  empty: { padding: 32, alignItems: 'center' },
  emptyText: { color: premium.textMuted, fontSize: 14 },
});
