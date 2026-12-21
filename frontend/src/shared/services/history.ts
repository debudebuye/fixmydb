import api from './api';
import { getDeviceId } from './device';
import type { AnalysisResult } from '../types/schema';

/** A saved analysis result stored on the backend for later review. */
export interface HistoryEntry {
  id: string;
  timestamp: string;
  healthScore: number;
  tablesFound: number;
  issuesCount: number;
  recommendationsCount: number;
  sqlPreview: string;
  dialect: string;
  fullResult?: AnalysisResult;
}

/** History is scoped to this browser's device ID, sent as a header (never in the URL). */
const deviceHeaders = () => ({ headers: { 'X-Device-Id': getDeviceId() } });

/** Fetch this device's saved analysis entries from the backend. Returns empty array on failure. */
export async function getHistory(): Promise<HistoryEntry[]> {
  try {
    const { data } = await api.get<HistoryEntry[]>('/history', deviceHeaders());
    return data;
  } catch (err) {
    if (import.meta.env.DEV) console.warn('[history] getHistory failed:', err);
    return [];
  }
}

/** Save an analysis result to this device's history. Returns false if the backend is unreachable. */
export async function addToHistory(entry: Omit<HistoryEntry, 'id' | 'timestamp'> & { fullResult?: AnalysisResult }): Promise<boolean> {
  try {
    await api.post('/history', entry, deviceHeaders());
    return true;
  } catch (err) {
    if (import.meta.env.DEV) console.warn('[history] addToHistory failed:', err);
    return false;
  }
}

/** Delete this device's saved history entries. Returns 'success' or 'error'. */
export async function clearHistory(): Promise<'success' | 'error'> {
  try {
    await api.delete('/history', deviceHeaders());
    return 'success';
  } catch (err: unknown) {
    if (import.meta.env.DEV) console.warn('[history] clearHistory failed:', err);
    return 'error';
  }
}
