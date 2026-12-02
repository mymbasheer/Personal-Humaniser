import { Clock, Trash2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { useAppStore } from '../store/useAppStore.js';

export function HistoryView(): ReactElement {
  const { history, loadHistoryEntry, clearHistory } = useAppStore();

  return (
    <section
      aria-label="Run History"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Runs (Last 30)
          </h2>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => void clearHistory()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear all
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No runs recorded yet. Refine a draft in the Editor to see it here.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {history.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => { loadHistoryEntry(entry); }}
                className="w-full py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {new Date(entry.timestamp).toLocaleString()}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {entry.tone} / {entry.strength}
                    </span>
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                      {entry.route}
                    </span>
                  </div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Click to load
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                  {entry.input}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
