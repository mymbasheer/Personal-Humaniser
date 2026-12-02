import { diffWords } from 'diff';
import type { ReactElement } from 'react';
import type { DiffMode } from '../store/useAppStore.js';

interface DiffViewerProps {
  original: string;
  rewritten: string;
  mode: DiffMode;
}

export function DiffViewer({ original, rewritten, mode }: DiffViewerProps): ReactElement {
  if (mode === 'side_by_side') {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Original
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {original}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            Revised Draft
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
            {rewritten}
          </div>
        </div>
      </div>
    );
  }

  const parts = diffWords(original, rewritten);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        Inline Word Diff
      </div>
      <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
        {parts.map((part, idx) => {
          if (part.added) {
            return (
              <ins
                key={idx}
                className="rounded bg-emerald-100 px-0.5 text-emerald-900 no-underline dark:bg-emerald-900/50 dark:text-emerald-200"
              >
                {part.value}
              </ins>
            );
          }
          if (part.removed) {
            return (
              <del
                key={idx}
                className="rounded bg-rose-100 px-0.5 text-rose-800 line-through dark:bg-rose-900/40 dark:text-rose-300"
              >
                {part.value}
              </del>
            );
          }
          return <span key={idx}>{part.value}</span>;
        })}
      </div>
    </div>
  );
}
