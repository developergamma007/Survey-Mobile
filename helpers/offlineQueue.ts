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
};

const QUEUE_FILE = `${FileSystem.documentDirectory}pulse_sync_offline_queue.json`;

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

export async function listOfflineQueueItems(): Promise<OfflineQueueItem[]> {
  const items = await readRaw();
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function enqueueOfflineSubmission(
  payload: Record<string, unknown>,
  audioUri: string | null,
): Promise<OfflineQueueItem> {
  const clientSubmissionId = newClientSubmissionId();
  const item: OfflineQueueItem = {
    id: clientSubmissionId,
    clientSubmissionId,
    createdAt: new Date().toISOString(),
    payload: { ...payload, clientSubmissionId },
    audioUri,
    status: 'pending',
  };
  const items = await readRaw();
  items.push(item);
  await writeRaw(items);
  return item;
}

export async function processOfflineQueue(token: string | null): Promise<{ synced: number; failed: number }> {
  if (!token) return { synced: 0, failed: 0 };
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
        const audioUpload = await uploadSurveyAudio(item.audioUri, token);
        payload.audioKey = audioUpload.audioKey ?? null;
        payload.audio_base64 = audioUpload.audio_base64 ?? null;
      }
      await axios.post(`${API_URL}/surveys`, payload, { headers });
      item.status = 'synced';
      item.lastError = undefined;
      synced += 1;
    } catch (error: unknown) {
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

  await writeRaw(items.filter((row) => row.status !== 'synced'));
  return { synced, failed };
}

export function isLikelyOfflineError(error: unknown): boolean {
  return axios.isAxiosError(error) && !error.response;
}