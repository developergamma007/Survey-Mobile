import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  AppState,
} from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { listOfflineQueueItems, processOfflineQueue, type OfflineQueueItem } from '../../helpers/offlineQueue';
import { SCREEN_PADDING } from '../../constants/layout';
import { surveyTheme, cardShadow, boxShadow } from '../../constants/surveyTheme';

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

function formatLogTime(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

export default function LogsScreen() {
  const { isAdminAuthenticated, isSurveyorLoggedIn, isAuthLoading, profile } = useAdminAuth();
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const loadItems = useCallback(async (syncFirst: boolean) => {
    const token = await SecureStore.getItemAsync('token');
    if (syncFirst && token) await processOfflineQueue(token);
    setItems(await listOfflineQueueItems());
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await loadItems(true);
    } finally {
      setLoading(false);
    }
  }, [loadItems]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const timer = setInterval(() => {
        void loadItems(true);
      }, 4000);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void loadItems(true);
      });
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [refresh, loadItems]),
  );

  useEffect(() => {
    void loadItems(false);
  }, [loadItems]);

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

  const displayName = profile?.display_name || profile?.username || '';

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <View style={styles.cardShadow}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View>
              <Text style={styles.headerTitle}>
                PulseSync <Text style={styles.headerAccent}>Intelligence</Text>
              </Text>
              <Text style={styles.headerTagline}>Submission Logs</Text>
            </View>
            {displayName ? <Text style={styles.headerHello}>Hello, {displayName}</Text> : null}
          </View>
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.content}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
          >
            <Text style={styles.title}>Offline and uploaded surveys</Text>
            <Text style={styles.subtitle}>Green = uploaded, amber = waiting to sync, red = needs attention. This list updates after each save and sync.</Text>
            <TouchableOpacity
              style={[styles.syncBtn, syncing && { opacity: 0.6 }]}
              disabled={syncing}
              onPress={async () => {
                setSyncing(true);
                try {
                  await loadItems(true);
                } finally {
                  setSyncing(false);
                }
              }}
            >
              <Text style={styles.syncBtnText}>{syncing ? 'Syncing…' : 'Sync now'}</Text>
            </TouchableOpacity>

            {items.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.empty}>No queued submissions yet. Surveys saved offline appear here immediately, then switch to Uploaded after sync.</Text>
              </View>
            ) : (
              items.map((item) => (
                <View key={item.id} style={styles.logCard}>
                  <Text style={[styles.badge, { color: statusColor(item.status) }]}>{statusLabel(item.status)}</Text>
                  <Text style={styles.meta}>{formatLogTime(item.syncedAt || item.createdAt)}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    Voter: {String(item.payload.interviewerName ?? item.payload.voterNameEn ?? '—')}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    Assembly: {String(item.payload.assembly ?? '—')}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    Ward: {String(item.payload.gbaWard ?? '—')}
                  </Text>
                  <Text style={styles.meta} numberOfLines={2}>
                    Booth: {String(item.payload.pollingStationNumber ?? '—')} {String(item.payload.pollingStationName ?? '')}
                  </Text>
                  {item.lastError ? <Text style={styles.error}>{item.lastError}</Text> : null}
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: surveyTheme.pageBg, paddingHorizontal: 10, paddingBottom: 8 },
  cardShadow: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: '#fff',
    ...cardShadow,
  },
  card: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: surveyTheme.border,
    backgroundColor: '#fff',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: surveyTheme.headerStart,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  headerAccent: { color: surveyTheme.accent },
  headerTagline: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: 'rgba(167, 243, 208, 0.9)',
  },
  headerHello: { fontSize: 11, fontWeight: '700', color: '#ffffff' },
  body: { flex: 1, backgroundColor: '#fafbfc' },
  content: { padding: SCREEN_PADDING, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: surveyTheme.pageBg },
  title: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  subtitle: { marginTop: 4, fontSize: 13, color: '#64748b', marginBottom: 16, lineHeight: 18 },
  syncBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 16,
    ...boxShadow,
  },
  syncBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    ...boxShadow,
  },
  empty: { fontSize: 14, color: '#64748b', lineHeight: 20 },
  logCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    ...boxShadow,
  },
  badge: { fontWeight: '800', fontSize: 13 },
  meta: { marginTop: 4, fontSize: 12, color: '#475569' },
  error: { marginTop: 6, fontSize: 11, color: '#b91c1c' },
});
