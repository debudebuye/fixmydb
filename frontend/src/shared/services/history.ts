import type { AnalysisResult } from '../types/schema';

/**
 * Analysis history, kept only in this browser's localStorage.
 * Nothing here is ever sent to the server.
 */
export interface HistoryEntry {
  id: string;
  timestamp: string;
  healthScore: number;
  tablesFound: number;
  issuesCount: number;
  recommendationsCount: number;
  sqlPreview: string;
  dialect: string;
  analysisMode?: string;
  /** The full result, so the analysis can be reopened. Dropped if storage is too full. */
  fullResult?: AnalysisResult;
}

export type NewHistoryEntry = Omit<HistoryEntry, 'id' | 'timestamp'>;

const STORAGE_KEY = 'fixmydb_history_v1';
/** Most entries kept; older ones are dropped first. */
export const MAX_HISTORY_ENTRIES = 20;

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readAll(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

/**
 * Write entries, shrinking the list if the browser's storage quota is hit:
 * first drop the oldest entries, then keep only the newest entry without its full result.
 */
function writeAll(entries: HistoryEntry[]): boolean {
  let list = entries.slice(0, MAX_HISTORY_ENTRIES);
  while (list.length > 0) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch {
      if (list.length > 1) {
        list = list.slice(0, -1);
      } else if (list[0].fullResult) {
        list = [{ ...list[0], fullResult: undefined }];
      } else {
        return false;
      }
    }
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** This browser's saved analyses, newest first. */
export function getHistory(): HistoryEntry[] {
  return readAll().sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

/** One saved analysis, or null if it no longer exists. */
export function getHistoryEntry(id: string): HistoryEntry | null {
  return readAll().find(e => e.id === id) ?? null;
}

/** Save an analysis. Returns false if the browser blocks storage (e.g. some private modes). */
export function addToHistory(entry: NewHistoryEntry): boolean {
  const saved: HistoryEntry = { ...entry, id: newId(), timestamp: new Date().toISOString() };
  return writeAll([saved, ...getHistory()]);
}

/** Remove one saved analysis. */
export function removeHistoryEntry(id: string): boolean {
  return writeAll(getHistory().filter(e => e.id !== id));
}

/** Remove all saved analyses from this browser. */
export function clearHistory(): boolean {
  try {
    localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
