import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  addToHistory, getHistory, getHistoryEntry, removeHistoryEntry, clearHistory, MAX_HISTORY_ENTRIES,
} from './history';
import type { NewHistoryEntry } from './history';
import type { AnalysisResult } from '../types/schema';

const entry = (score: number, withResult = false): NewHistoryEntry => ({
  healthScore: score,
  tablesFound: 2,
  issuesCount: 1,
  recommendationsCount: 3,
  sqlPreview: 'CREATE TABLE users (id INT PRIMARY KEY);',
  dialect: 'postgresql',
  ...(withResult ? { fullResult: { healthScore: score } as unknown as AnalysisResult } : {}),
});

describe('browser history', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('saves entries newest first with an id and timestamp', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    addToHistory(entry(50));
    vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));
    addToHistory(entry(90));
    vi.useRealTimers();

    const list = getHistory();
    expect(list.map(e => e.healthScore)).toEqual([90, 50]);
    expect(list[0].id).toBeTruthy();
    expect(list[0].timestamp).toBe('2026-01-02T00:00:00.000Z');
  });

  it('keeps the full result so an analysis can be reopened', () => {
    addToHistory(entry(77, true));
    const [saved] = getHistory();
    expect(getHistoryEntry(saved.id)?.fullResult).toEqual({ healthScore: 77 });
  });

  it(`keeps at most ${MAX_HISTORY_ENTRIES} entries`, () => {
    for (let i = 0; i < MAX_HISTORY_ENTRIES + 5; i++) addToHistory(entry(i));
    expect(getHistory()).toHaveLength(MAX_HISTORY_ENTRIES);
  });

  it('removes one entry and clears all', () => {
    addToHistory(entry(10));
    addToHistory(entry(20));
    const [first] = getHistory();
    removeHistoryEntry(first.id);
    expect(getHistory()).toHaveLength(1);
    expect(getHistoryEntry(first.id)).toBeNull();

    clearHistory();
    expect(getHistory()).toEqual([]);
  });

  it('drops old entries when storage is full', () => {
    addToHistory(entry(1));
    addToHistory(entry(2));
    const realSetItem = Storage.prototype.setItem;
    // Simulate a quota that only fits one entry.
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if ((JSON.parse(value) as unknown[]).length > 1) throw new DOMException('full', 'QuotaExceededError');
      realSetItem.call(this, key, value);
    });

    expect(addToHistory(entry(3))).toBe(true);
    expect(getHistory().map(e => e.healthScore)).toEqual([3]);
  });

  it('returns an empty list when stored data is corrupt', () => {
    localStorage.setItem('fixmydb_history_v1', 'not json');
    expect(getHistory()).toEqual([]);
  });
});
