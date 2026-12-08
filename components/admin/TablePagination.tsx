import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { premium } from '../../constants/premiumTheme';

type Props = {
  total: number;
  offset: number;
  pageSize: number;
  onPageChange: (nextOffset: number) => void;
};

export default function TablePagination({ total, offset, pageSize, onPageChange }: Props) {
  const safeSize = pageSize > 0 ? pageSize : 50;
  const pageCount = total === 0 ? 1 : Math.ceil(total / safeSize);
  const currentPage = Math.floor(offset / safeSize) + 1;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + safeSize, total);

  const go = (page: number) => {
    const clamped = Math.max(1, Math.min(page, pageCount));
    onPageChange((clamped - 1) * safeSize);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.meta}>{total === 0 ? 'No rows' : `${from}–${to} of ${total}`}</Text>
      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.btn, currentPage <= 1 && styles.btnDisabled]}
          disabled={currentPage <= 1}
          onPress={() => go(currentPage - 1)}
        >
          <Text style={styles.btnText}>Prev</Text>
        </TouchableOpacity>
        <Text style={styles.page}>
          {currentPage}/{pageCount}
        </Text>
        <TouchableOpacity
          style={[styles.btn, currentPage >= pageCount && styles.btnDisabled]}
          disabled={currentPage >= pageCount}
          onPress={() => go(currentPage + 1)}
        >
          <Text style={styles.btnText}>Next</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 8,
  },
  meta: { fontSize: 11, fontWeight: '700', color: premium.textMuted, flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontSize: 11, fontWeight: '800', color: '#4338CA' },
  page: { fontSize: 11, fontWeight: '800', color: premium.text },
});