import { AlertTriangle, CheckCircle2, Info, RotateCcw } from 'lucide-react';
import type { ReactElement } from 'react';
import type { PipelineQualityReport } from '../types.js';

interface QualityReportPanelProps {
  report: PipelineQualityReport;
  retryingParagraphIndex: number | null;
  onRetryParagraph: (paragraphIndex: number, original: string) => void;
  onKeepOriginal: (paragraphIndex: number) => void;
}

export function QualityReportPanel({
  report,
  retryingParagraphIndex,
  onRetryParagraph,
  onKeepOriginal,
}: QualityReportPanelProps): ReactElement {
  const usedLexicalFallback = report.paragraphs.some(
    (p) => p.meaningCheck.method === 'lexical',
  );
  const flaggedParagraphs = report.paragraphs.filter((p) => p.status === 'flagged');

  return (
    <section
      aria-label="Quality Report"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Quality &amp; Meaning Report
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {report.paragraphs.length} paragraph{report.paragraphs.length === 1 ? '' : 's'}
        </span>
      </div>

      {usedLexicalFallback && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Embeddings were skipped (low memory or unavailable); lexical similarity fallback was
            used for meaning checks. {report.similarityMethodNote}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stock Phrases</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {report.stockPhrasesBefore} &rarr; {report.stockPhrasesAfter}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sentence Std Dev</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {report.sentenceLengthStdDevBefore.toFixed(1)} &rarr;{' '}
            {report.sentenceLengthStdDevAfter.toFixed(1)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs text-slate-500 dark:text-slate-400">Length Change</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {report.lengthChangePercent >= 0 ? '+' : ''}
            {report.lengthChangePercent.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs text-slate-500 dark:text-slate-400">Flagged</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {report.flaggedCount}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Per-Paragraph Breakdown
        </h3>
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {report.paragraphs.map((p) => {
            const routeLabel =
              p.routeKind === 'local' ? `Local (${p.model})` : `Cloud (${p.providerId})`;
            return (
              <li
                key={p.index}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  {p.status === 'flagged' ? (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  )}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Paragraph {p.index + 1}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {routeLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
                  <span>
                    Meaning: {p.meaningCheck.passed ? 'Passed' : 'Flagged'} ({p.meaningCheck.method}
                    , {p.meaningCheck.score.toFixed(2)})
                  </span>
                  <span>{p.durationMs}ms</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {flaggedParagraphs.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
            Flagged Paragraphs (Review Recommended)
          </h3>
          {flaggedParagraphs.map((p) => (
            <div
              key={p.index}
              className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Paragraph {p.index + 1}
                  {p.meaningCheck.reason ? ` — ${p.meaningCheck.reason}` : ''}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { onKeepOriginal(p.index); }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Keep original
                  </button>
                  <button
                    type="button"
                    disabled={retryingParagraphIndex === p.index}
                    onClick={() => { onRetryParagraph(p.index, p.original); }}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {retryingParagraphIndex === p.index ? 'Retrying...' : 'Retry'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="rounded border border-slate-200 bg-white p-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <div className="mb-1 font-semibold text-slate-500">Original</div>
                  <p className="whitespace-pre-wrap">{p.original}</p>
                </div>
                <div className="rounded border border-amber-200 bg-white p-2.5 text-xs text-slate-900 dark:border-amber-900/40 dark:bg-slate-900 dark:text-slate-100">
                  <div className="mb-1 font-semibold text-amber-700 dark:text-amber-400">
                    Rewrite
                  </div>
                  <p className="whitespace-pre-wrap">{p.rewritten}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
