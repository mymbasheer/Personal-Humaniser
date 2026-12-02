import Store from 'electron-store';
import type { PipelineQualityReport, RoutingMode, Strength, Tone } from '@humaniser/core';

export interface HistoryEntry {
  id: string;
  timestamp: number;
  route: string;
  tone: Tone;
  strength: Strength;
  routingMode: RoutingMode;
  input: string;
  output: string;
  qualityReport: PipelineQualityReport;
}

const MAX_HISTORY_ENTRIES = 30;

const store = new Store<{ history: HistoryEntry[] }>({
  name: 'humaniser-history',
  defaults: {
    history: [],
  },
});

export function listHistory(): HistoryEntry[] {
  const items = store.get('history');
  return Array.isArray(items) ? items : [];
}

export function addHistoryEntry(entry: Omit<HistoryEntry, 'id' | 'timestamp'>): HistoryEntry {
  const fullEntry: HistoryEntry = {
    ...entry,
    id: `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
  };
  const current = listHistory();
  const next = [fullEntry, ...current].slice(0, MAX_HISTORY_ENTRIES);
  store.set('history', next);
  return fullEntry;
}

export function clearHistory(): void {
  store.set('history', []);
}
