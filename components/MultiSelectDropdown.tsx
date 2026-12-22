import { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { premium } from '../constants/premiumTheme';

export type MultiSelectOption = {
  id: string;
  label: string;
  searchText?: string;
};

type Props = {
  options: MultiSelectOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  allLabel?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
};

export default function MultiSelectDropdown({
  options,
  selectedIds,
  onChange,
  placeholder,
  allLabel = 'All assemblies',
  searchPlaceholder = 'Search assembly or number…',
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = options.length > 0 && options.every((option) => selectedSet.has(option.id));

  const triggerLabel = useMemo(() => {
    if (!selectedIds.length) return placeholder;
    if (allSelected) return allLabel;
    const labels = options.filter((option) => selectedSet.has(option.id)).map((option) => option.label);
    if (labels.length <= 2) return labels.join(', ');
    return `${labels.length} assemblies selected`;
  }, [allLabel, allSelected, options, placeholder, selectedIds.length, selectedSet]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) =>
      `${option.label} ${option.searchText || ''} ${option.id}`.toLowerCase().includes(q),
    );
  }, [options, query]);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((value) => value !== id));
      return;
    }
    onChange([...selectedIds, id]);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={[styles.trigger, disabled && styles.triggerDisabled]}
        onPress={() => {
          if (disabled) return;
          setOpen((value) => !value);
        }}
        disabled={disabled}
      >
        <Text style={[styles.triggerText, !selectedIds.length && styles.placeholder]} numberOfLines={2}>
          {triggerLabel}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#64748B" />
      </TouchableOpacity>
      {open && !disabled ? (
        <View style={styles.panel}>
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor="#94A3B8"
          />
          <ScrollView style={styles.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <TouchableOpacity
              style={styles.row}
              onPress={() => onChange(allSelected ? [] : options.map((option) => option.id))}
            >
              <Ionicons
                name={allSelected ? 'checkbox' : 'square-outline'}
                size={18}
                color={allSelected ? '#4338CA' : '#94A3B8'}
              />
              <Text style={styles.rowText}>{allLabel}</Text>
            </TouchableOpacity>
            {visible.map((option) => {
              const selected = selectedSet.has(option.id);
              return (
                <TouchableOpacity key={option.id} style={styles.row} onPress={() => toggle(option.id)}>
                  <Ionicons
                    name={selected ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={selected ? '#4338CA' : '#94A3B8'}
                  />
                  <Text style={styles.rowText}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
            {!visible.length ? <Text style={styles.empty}>No assemblies match your search.</Text> : null}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  trigger: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: premium.border,
    borderRadius: premium.radius.md,
    backgroundColor: premium.bgCard,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  triggerDisabled: { opacity: 0.55, backgroundColor: '#f8fafc' },
  triggerText: { flex: 1, fontSize: 15, fontWeight: '600', color: premium.text },
  placeholder: { color: premium.textLight, fontWeight: '500' },
  panel: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: premium.border,
    borderRadius: premium.radius.md,
    backgroundColor: premium.bgCard,
    overflow: 'hidden',
  },
  search: {
    margin: 8,
    borderWidth: 1,
    borderColor: premium.border,
    borderRadius: premium.radius.sm,
    backgroundColor: '#f8fafc',
    minHeight: 42,
    paddingHorizontal: 10,
    fontSize: 14,
    color: premium.text,
  },
  list: { maxHeight: 220 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#f1f5f9',
  },
  rowText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#334155' },
  empty: { padding: 14, color: premium.textLight, fontSize: 13 },
});
