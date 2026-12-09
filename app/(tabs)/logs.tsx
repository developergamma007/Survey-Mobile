import { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, RefreshControl, Alert } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { listOfflineQueueItems, processOfflineQueue, type OfflineQueueItem } from '../../helpers/offlineQueue';
import { SCREEN_PADDING } from '../../constants/layout';

function statusColor(status: OfflineQueueItem['status']) {
  if (status === 'synced') return '#047857';
  if (status === 'failed') return '#b91c1c';
  return '#b45309';
}

function statusLabel(status: OfflineQueueItem['status']) {
  if (status === 'synced') return 'Uploaded';
  if (status === 'failed') return 'Failed';
  return 'Pending sync';
}

export default function LogsScreen() {
  const { isAdminAuthenticated, isSurveyorLoggedIn, isAuthLoading } = useAdminAuth();
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const token = await SecureStore.getItemAsync('token');
      if (token) await processOfflineQueue(token);
      setItems(await listOfflineQueueItems());
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (isAuthLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#059669" />
      </View>
    );
  }

  if (isAdminAuthenticated || !isSurveyorLoggedIn) {
    return <Redirect href="/(tabs)/home" />;
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
    >
      <Text style={styles.title}>Submission logs</Text>
      <Text style={styles.subtitle}>Green = uploaded, amber = waiting to sync, red = needs attention.</Text>
      <TouchableOpacity
        style={[styles.syncBtn, syncing && { opacity: 0.6 }]}
        disabled={syncing}
        onPress={async () => {
          setSyncing(true);
          try {
            const token = await SecureStore.getItemAsync('token');
            await processOfflineQueue(token);
            setItems(await listOfflineQueueItems());
          } finally {
            setSyncing(false);
          }
        }}
      >
        <Text style={styles.syncBtnText}>{syncing ? 'Syncing…' : 'Sync now'}</Text>
      </TouchableOpacity>

      {items.length === 0 ? (
        <Text style={styles.empty}>No queued submissions. Surveys saved offline while disconnected appear here.</Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.card}>
            <Text style={[styles.badge, { color: statusColor(item.status) }]}>{statusLabel(item.status)}</Text>
            <Text style={styles.meta}>{new Date(item.createdAt).toLocaleString()}</Text>
            <Text style={styles.meta} numberOfLines={1}>
              Ward: {String(item.payload.gbaWard ?? '—')}
            </Text>
            {item.lastError ? <Text style={styles.error}>{item.lastError}</Text> : null}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: SCREEN_PADDING, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: '#0f172a' },
  subtitle: { marginTop: 4, fontSize: 13, color: '#64748b', marginBottom: 16 },
  syncBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#0f172a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 16,
  },
  syncBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  empty: { fontSize: 14, color: '#64748b', lineHeight: 20 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  badge: { fontWeight: '700', fontSize: 13 },
  meta: { marginTop: 4, fontSize: 12, color: '#475569' },
  error: { marginTop: 6, fontSize: 11, color: '#b91c1c' },
});