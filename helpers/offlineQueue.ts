import * as FileSystem from 'expo-file-system/legacy';
import axios from 'axios';
import { API_URL } from '../constants/config';
import { uploadSurveyAudio } from './surveyApi';

export type OfflineQueueItem = {
  id: string;
  clientSubmissionId: string;
  createdAt: string;
  payload: Record<string, unknown>;
  audioUri: string | null;
  status: 'pending' | 'synced' | 'failed';
  lastError?: string;
  syncedAt?: string;
};

const MAX_SYNCED_LOGS = 40;

const QUEUE_FILE = `${FileSystem.documentDirectory}pulse_sync_offline_queue.json`;
const AUDIO_DIR = `${FileSystem.documentDirectory}offline_audio/`;

function newClientSubmissionId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `offline-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function readRaw(): Promise<OfflineQueueItem[]> {
  try {
    const info = await FileSystem.getInfoAsync(QUEUE_FILE);
    if (!info.exists) return [];
    const text = await FileSystem.readAsStringAsync(QUEUE_FILE);
    const parsed = JSON.parse(text) as OfflineQueueItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeRaw(items: OfflineQueueItem[]): Promise<void> {
  await FileSystem.writeAsStringAsync(QUEUE_FILE, JSON.stringify(items));
}

async function persistAudioForQueue(sourceUri: string | null, itemId: string): Promise<string | null> {
  if (!sourceUri) return null;
  try {
    const info = await FileSystem.getInfoAsync(sourceUri);
    if (!info.exists) return null;
    await FileSystem.makeDirectoryAsync(AUDIO_DIR, { intermediates: true }).catch(() => {});
    const dest = `${AUDIO_DIR}${itemId}.m4a`;
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    return dest;
  } catch {
    return sourceUri;
  }
}

export async function listOfflineQueueItems(): Promise<OfflineQueueItem[]> {
  const items = await readRaw();
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Queue full survey payload; copies recording into app storage for later sync. */
export async function enqueueOfflineSubmission(
  payload: Record<string, unknown>,
  audioUri: string | null,
): Promise<OfflineQueueItem> {
  const clientSubmissionId =
    (typeof payload.clientSubmissionId === 'string' && payload.clientSubmissionId.trim()) ||
    newClientSubmissionId();
  const itemId = clientSubmissionId;
  const persistedAudio = await persistAudioForQueue(audioUri, itemId);
  const cleanPayload: Record<string, unknown> = { ...payload, clientSubmissionId };
  delete cleanPayload.audioKey;
  delete cleanPayload.audio_base64;

  const item: OfflineQueueItem = {
    id: itemId,
    clientSubmissionId,
    createdAt: new Date().toISOString(),
    payload: cleanPayload,
    audioUri: persistedAudio,
    status: 'pending',
  };
  const items = await readRaw();
  items.push(item);
  await writeRaw(items);
  return item;
}

export async function recordSyncedSubmission(
  payload: Record<string, unknown>,
): Promise<OfflineQueueItem> {
  const clientSubmissionId =
    (typeof payload.clientSubmissionId === 'string' && payload.clientSubmissionId.trim()) ||
    newClientSubmissionId();
  const item: OfflineQueueItem = {
    id: clientSubmissionId,
    clientSubmissionId,
    createdAt: new Date().toISOString(),
    payload: (() => {
      const clean: Record<string, unknown> = { ...payload, clientSubmissionId };
      delete clean.audioKey;
      delete clean.audio_base64;
      return clean;
    })(),
    audioUri: null,
    status: 'synced',
    syncedAt: new Date().toISOString(),
  };
  const items = await readRaw();
  const withoutDup = items.filter((row) => row.clientSubmissionId !== clientSubmissionId);
  withoutDup.push(item);
  const unsynced = withoutDup.filter((row) => row.status !== 'synced');
  const syncedRows = withoutDup
    .filter((row) => row.status === 'synced')
    .sort((a, b) => (b.syncedAt || b.createdAt).localeCompare(a.syncedAt || a.createdAt))
    .slice(0, MAX_SYNCED_LOGS);
  await writeRaw([...unsynced, ...syncedRows]);
  return item;
}

export async function processOfflineQueue(token: string | null): Promise<{ synced: number; failed: number; pending: number }> {
  if (!token) return { synced: 0, failed: 0, pending: 0 };
  const items = await readRaw();
  let synced = 0;
  let failed = 0;
  const headers = { Authorization: `Bearer ${token}` };

  for (const item of items) {
    if (item.status === 'synced') continue;
    try {
      let payload: Record<string, unknown> = {
        ...item.payload,
        clientSubmissionId: item.clientSubmissionId,
      };
      if (item.audioUri && !payload.audioKey && !payload.audio_base64) {
        const info = await FileSystem.getInfoAsync(item.audioUri);
        if (!info.exists) {
          item.lastError = 'Recording file missing on device';
          item.status = 'failed';
          failed += 1;
          continue;
        }
        const audioUpload = await uploadSurveyAudio(item.audioUri, token);
        payload.audioKey = audioUpload.audioKey ?? null;
        payload.audio_base64 = audioUpload.audio_base64 ?? null;
      }
      await axios.post(`${API_URL}/surveys`, payload, { headers, timeout: 120_000 });
      item.status = 'synced';
      item.lastError = undefined;
      item.syncedAt = new Date().toISOString();
      synced += 1;
      if (item.audioUri?.startsWith(AUDIO_DIR)) {
        await FileSystem.deleteAsync(item.audioUri, { idempotent: true }).catch(() => {});
      }
    } catch (error: unknown) {
      if (isLikelyOfflineError(error)) {
        item.lastError = 'Waiting for network';
        continue;
      }
      if (axios.isAxiosError(error) && error.response?.status && error.response.status < 500) {
        item.status = 'failed';
        item.lastError =
          typeof error.response.data?.detail === 'string'
            ? error.response.data.detail
            : error.message;
        failed += 1;
      } else {
        item.lastError = axios.isAxiosError(error) ? error.message : 'Sync pending';
      }
    }
  }

  const unsynced = items.filter((row) => row.status !== 'synced');
  const syncedRows = items
    .filter((row) => row.status === 'synced')
    .sort((a, b) => (b.syncedAt || b.createdAt).localeCompare(a.syncedAt || a.createdAt))
    .slice(0, MAX_SYNCED_LOGS);
  const remaining = [...unsynced, ...syncedRows];
  await writeRaw(remaining);
  const pending = remaining.filter((r) => r.status === 'pending').length;
  return { synced, failed, pending };
}

export async function syncOfflineQueueWithStoredToken(): Promise<{ synced: number; failed: number; pending: number }> {
  try {
    const SecureStore = await import('expo-secure-store');
    const token = await SecureStore.getItemAsync('token');
    return processOfflineQueue(token);
  } catch {
    return { synced: 0, failed: 0, pending: 0 };
  }
}

export function isLikelyOfflineError(error: unknown): boolean {
  if (axios.isAxiosError(error)) {
    if (!error.response) return true;
    if (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') return true;
    return false;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (
      msg.includes('network error') ||
      msg.includes('network request failed') ||
      msg.includes('timeout') ||
      msg.includes('internet') ||
      msg.includes('offline')
    ) {
      return true;
    }
  }
  return false;
}