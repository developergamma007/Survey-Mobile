import { Modal, View, Text, TouchableOpacity, FlatList, StyleSheet, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { premium } from '../../constants/premiumTheme';

export type ColumnPickerItem = {
  key: string;
  label: string;
  activeCount?: number;
};

type Props = {
  visible: boolean;
  columns: ColumnPickerItem[];
  onClose: () => void;
  onSelect: (column: ColumnPickerItem) => void;
};

export default function ColumnPickerModal({ visible, columns, onClose, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 12) + 8;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismissArea} onPress={onClose} accessibilityLabel="Close column list" />
        <View style={[styles.card, { paddingBottom: bottomPad }]}>
          <Text style={styles.title}>Choose a column</Text>
          <FlatList
            data={columns}
            keyExtractor={(item) => item.key}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                onPress={() => onSelect(item)}
                activeOpacity={0.8}
              >
                <Text style={styles.rowText}>{item.label}</Text>
                {item.activeCount ? (
                  <Text style={styles.badge}>{item.activeCount}</Text>
                ) : null}
              </TouchableOpacity>
            )}
          />
          <TouchableOpacity style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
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
  list: { maxHeight: 420 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  rowText: { flex: 1, fontSize: 14, fontWeight: '600', color: premium.text },
  badge: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    color: '#4338CA',
    backgroundColor: '#EEF2FF',
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  cancel: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  cancelText: { fontWeight: '700', color: '#64748B' },
});
