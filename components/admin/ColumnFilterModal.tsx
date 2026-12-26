import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { premium } from '../../constants/premiumTheme';
import { EMPTY_FILTER_VALUE, type ColumnFiltersState } from '../../helpers/columnFilters';
import type { ColumnValuesPage } from '../../helpers/columnFiltersApi';
import { fetchFieldRecordsColumnValues } from '../../helpers/columnFiltersApi';

type Props = {
  visible: boolean;
  columnKey: string;
  columnLabel: string;
  selected: string[];
  onClose: () => void;
  onApply: (values: string[]) => void;
  columnFilters: ColumnFiltersState;
  /** When omitted, uses field-records column-values API. */
  fetchColumnValues?: (
    column: string,
    search: string,
    offset: number,
    limit: number,
    filters: ColumnFiltersState,
  ) => Promise<ColumnValuesPage>;
  selectedWard?: string;
  reviewStatus?: string;
  durMin?: string;
  durMax?: string;
  recordSet?: 'active' | 'deleted' | 'insights';
};

function displayValue(value: string): string {
  return value === EMPTY_FILTER_VALUE ? '(empty)' : value;
}

export default function ColumnFilterModal({
  visible,
  columnKey,
  columnLabel,
  selected,
  onClose,
  onApply,
  fetchColumnValues,
  selectedWard = '',
  reviewStatus = 'all',
  durMin = '',
  durMax = '',
  recordSet = 'active',
  columnFilters,
}: Props) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 12) + 8;
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>(selected);
  const [items, setItems] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPicked(selected);
    setSearch('');
    setItems([]);
    setOffset(0);
    setTotal(0);
  }, [visible, selected, columnKey]);

  const load = useCallback(
    async (nextOffset: number, reset: boolean) => {
      setLoading(true);
      try {
        const token = await SecureStore.getItemAsync('token');
        if (!token) return;
        const loader =
          fetchColumnValues ??
          ((column, s, off, lim, filters) =>
            fetchFieldRecordsColumnValues(token, {
              column,
              search: s,
              offset: off,
              limit: lim,
              selectedWard,
              reviewStatus,
              durMin,
              durMax,
              columnFilters: filters,
              recordSet,
            }));
        const page = await loader(columnKey, search.trim(), nextOffset, 40, columnFilters);
        setTotal(page.total);
        setOffset(nextOffset + page.items.length);
        setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
      } finally {
        setLoading(false);
      }
    },
    [columnKey, search, selectedWard, reviewStatus, durMin, durMax, columnFilters, recordSet, fetchColumnValues],
  );

  useEffect(() => {
    if (!visible || !columnKey) return;
    const handle = setTimeout(() => void load(0, true), 300);
    return () => clearTimeout(handle);
  }, [visible, columnKey, search, load]);

  const toggle = (value: string) => {
    setPicked((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismissArea} onPress={onClose} accessibilityLabel="Close filter" />
        <View style={[styles.card, { paddingBottom: bottomPad }]}>
          <Text style={styles.title}>Filter: {columnLabel}</Text>
          <TextInput
            style={styles.search}
            value={search}
            onChangeText={setSearch}
            placeholder="Search values…"
            placeholderTextColor="#94A3B8"
          />
          {loading && items.length === 0 ? (
            <ActivityIndicator style={{ marginVertical: 24 }} color={premium.login.emeraldDark} />
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              onEndReached={() => {
                if (!loading && items.length < total) void load(offset, false);
              }}
              onEndReachedThreshold={0.3}
              renderItem={({ item }) => {
                const on = picked.includes(item);
                return (
                  <TouchableOpacity style={[styles.row, on && styles.rowOn]} onPress={() => toggle(item)}>
                    <Text style={styles.rowText} numberOfLines={2}>
                      {displayValue(item)}
                    </Text>
                    <Text style={styles.check}>{on ? '✓' : ''}</Text>
                  </TouchableOpacity>
                );
              }}
              ListFooterComponent={loading ? <ActivityIndicator style={{ margin: 12 }} /> : null}
            />
          )}
          <View style={styles.actions}>
            <TouchableOpacity style={styles.muted} onPress={onClose}>
              <Text style={styles.mutedText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primary}
              onPress={() => {
                onApply(picked);
                onClose();
              }}
            >
              <Text style={styles.primaryText}>Apply{picked.length ? ` (${picked.length})` : ''}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  dismissArea: { flex: 1 },
  card: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '80%',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  title: { fontSize: 16, fontWeight: '800', color: premium.text, marginBottom: 10 },
  search: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    fontSize: 14,
  },
  list: { maxHeight: 320 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rowOn: { backgroundColor: '#EEF2FF' },
  rowText: { flex: 1, fontSize: 13, color: premium.text },
  check: { width: 24, textAlign: 'center', fontWeight: '800', color: '#4338CA' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  muted: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  mutedText: { fontWeight: '700', color: '#64748B' },
  primary: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#4338CA',
    alignItems: 'center',
  },
  primaryText: { fontWeight: '800', color: '#fff' },
});
