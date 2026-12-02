import {
  Check,
  Copy,
  Download,
  FileUp,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactElement } from 'react';
import type { RoutingMode, Strength, Tone } from '../types.js';
import { useAppStore } from '../store/useAppStore.js';
import { DiffViewer } from './DiffViewer.js';
import { QualityReportPanel } from './QualityReportPanel.js';

const MAX_WORDS = 3000;

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function EditorView(): ReactElement {
  const {
    draftText,
    tone,
    strength,
    routingMode,
    selectedStyleProfileId,
    protectListText,
    settings,
    isRunning,
    progress,
    paragraphStatuses,
    result,
    error,
    diffMode,
    retryingParagraphIndex,
    setDraftText,
    setTone,
    setStrength,
    setRoutingMode,
    setSelectedStyleProfileId,
    setProtectListText,
    setDiffMode,
    runHumanize,
    cancelHumanize,
    retryParagraph,
    keepOriginalParagraph,
    addStyleProfile,
    deleteStyleProfile,
  } = useAppStore();

  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showNewProfile, setShowNewProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileSample, setNewProfileSample] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const wordCount = countWords(draftText);
  const isOverLimit = wordCount > MAX_WORDS;
  const styleProfiles = settings?.styleProfiles ?? [];

  const handleFile = async (file: File): Promise<void> => {
    if (!file.name.endsWith('.txt') && !file.name.endsWith('.md')) return;
    const text = await file.text();
    setDraftText(text);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  };

  const handleCopyOutput = async (): Promise<void> => {
    if (!result?.rewritten) return;
    await navigator.clipboard.writeText(result.rewritten);
    setCopied(true);
    setTimeout(() => { setCopied(false); }, 1800);
  };

  const handleSaveOutput = (ext: 'txt' | 'md'): void => {
    if (!result?.rewritten) return;
    const blob = new Blob([result.rewritten], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `humanised-draft.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateProfile = async (): Promise<void> => {
    if (!newProfileName.trim() || !newProfileSample.trim()) return;
    await addStyleProfile(newProfileName, newProfileSample);
    setNewProfileName('');
    setNewProfileSample('');
    setShowNewProfile(false);
  };

  const progressPercent =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <section
        aria-label="Draft Controls"
        className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-4"
      >
        <div>
          <label
            htmlFor="tone-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Tone
          </label>
          <select
            id="tone-select"
            value={tone}
            onChange={(e) => { setTone(e.target.value as Tone); }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="casual">Casual</option>
            <option value="neutral">Neutral</option>
            <option value="professional">Professional</option>
            <option value="academic">Academic</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="strength-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Strength
          </label>
          <select
            id="strength-select"
            value={strength}
            onChange={(e) => { setStrength(e.target.value as Strength); }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="light">Light</option>
            <option value="balanced">Medium</option>
            <option value="strong">Strong</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="routing-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Routing
          </label>
          <select
            id="routing-select"
            value={routingMode}
            disabled={settings?.localOnly}
            onChange={(e) => { setRoutingMode(e.target.value as RoutingMode); }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="cloud_first">Cloud first</option>
            <option value="local_first">Local first</option>
            <option value="local_only">Local only</option>
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="style-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Style Profile (Optional)
            </label>
            <button
              type="button"
              onClick={() => { setShowNewProfile((v) => !v); }}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <select
              id="style-select"
              value={selectedStyleProfileId ?? ''}
              onChange={(e) => { setSelectedStyleProfileId(e.target.value || null); }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">None</option>
              {styleProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {selectedStyleProfileId && (
              <button
                type="button"
                aria-label="Delete selected style profile"
                onClick={() => void deleteStyleProfile(selectedStyleProfileId)}
                className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {showNewProfile && (
        <section
          aria-label="Create Style Profile"
          className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20"
        >
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            New Style Profile
          </div>
          <input
            type="text"
            placeholder="Profile name (e.g., My Blog Voice)"
            value={newProfileName}
            onChange={(e) => { setNewProfileName(e.target.value); }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <textarea
            rows={3}
            placeholder="Paste a short writing sample (1-3 paragraphs) representing your style..."
            value={newProfileSample}
            onChange={(e) => { setNewProfileSample(e.target.value); }}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowNewProfile(false); }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCreateProfile()}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Save Profile
            </button>
          </div>
        </section>
      )}

      {/* Input Area */}
      <section
        aria-label="Draft Input"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => { setIsDragging(false); }}
        onDrop={handleDrop}
        className={`rounded-xl border bg-white p-4 shadow-sm transition-colors dark:bg-slate-900 ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/30 dark:bg-indigo-950/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="draft-textarea"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Your Draft
          </label>
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <FileUp className="h-3.5 w-3.5" />
              Open .txt / .md
            </button>
            <span
              className={`text-xs font-medium ${
                isOverLimit
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {wordCount.toLocaleString()} / {MAX_WORDS.toLocaleString()} words
            </span>
          </div>
        </div>

        <textarea
          id="draft-textarea"
          rows={9}
          value={draftText}
          onChange={(e) => { setDraftText(e.target.value); }}
          placeholder="Paste or drop a .txt / .md draft here to refine its clarity, flow, and tone..."
          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
        />

        {isOverLimit && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            Draft exceeds the {MAX_WORDS.toLocaleString()}-word limit. Please shorten it before
            running.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[260px] flex-1">
            <label
              htmlFor="protect-list"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Protect List (optional, comma-separated terms/citations to keep unchanged)
            </label>
            <input
              id="protect-list"
              type="text"
              value={protectListText}
              onChange={(e) => { setProtectListText(e.target.value); }}
              placeholder="e.g., HIPAA, Q3-2025, Dr. Patel"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={() => void cancelHumanize()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
              >
                <Square className="h-4 w-4" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={!draftText.trim() || isOverLimit}
                onClick={() => void runHumanize()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Refine Draft
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Progress */}
      {isRunning && progress && (
        <section
          aria-label="Refinement Progress"
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>
              Processing paragraph {Math.min(progress.completed + 1, progress.total)} of{' '}
              {progress.total}
            </span>
            <span>{progressPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${String(progressPercent)}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(paragraphStatuses).map(([idx, status]) => (
              <span
                key={idx}
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  status === 'done'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : status === 'flagged'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                      : status === 'rewriting' || status === 'checking'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                P{Number(idx) + 1}: {status}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Output & Diff */}
      {result && (
        <div className="space-y-5">
          <section
            aria-label="Output Comparison"
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Output
                </h2>
                <div
                  role="group"
                  aria-label="Diff view mode"
                  className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700"
                >
                  <button
                    type="button"
                    onClick={() => { setDiffMode('side_by_side'); }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      diffMode === 'side_by_side'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Side by side
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDiffMode('inline'); }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      diffMode === 'inline'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Inline diff
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyOutput()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => { handleSaveOutput('txt'); }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  .txt
                </button>
                <button
                  type="button"
                  onClick={() => { handleSaveOutput('md'); }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </button>
              </div>
            </div>

            <DiffViewer
              original={result.original}
              rewritten={result.rewritten}
              mode={diffMode}
            />
          </section>

          <QualityReportPanel
            report={result.qualityReport}
            retryingParagraphIndex={retryingParagraphIndex}
            onRetryParagraph={(idx, orig) => void retryParagraph(idx, orig)}
            onKeepOriginal={keepOriginalParagraph}
          />
        </div>
      )}
    </div>
  );
}
