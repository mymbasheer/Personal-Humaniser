import { create } from 'zustand';
import type {
  AppSettings,
  DetectedHardwareProfile,
  HistoryEntry,
  HumanizeProgressEvent,
  OllamaPullProgressEvent,
  OllamaStatusResult,
  PipelineParagraphReport,
  PipelineResponse,
  RoutingMode,
  Strength,
  StyleProfile,
  Tone,
} from '../types.js';

export type ParagraphUiStatus = 'queued' | 'rewriting' | 'checking' | 'done' | 'flagged';
export type DiffMode = 'side_by_side' | 'inline';
export type ActiveTab = 'editor' | 'history' | 'settings';

interface AppState {
  initialized: boolean;
  settings: AppSettings | null;
  draftText: string;
  tone: Tone;
  strength: Strength;
  routingMode: RoutingMode;
  selectedStyleProfileId: string | null;
  protectListText: string;
  isRunning: boolean;
  progress: HumanizeProgressEvent | null;
  paragraphStatuses: Record<number, ParagraphUiStatus>;
  result: PipelineResponse | null;
  error: string | null;
  diffMode: DiffMode;
  activeTab: ActiveTab;
  history: HistoryEntry[];
  keyStatus: Record<string, boolean>;
  hardwareProfile: DetectedHardwareProfile | null;
  ollamaStatus: OllamaStatusResult | null;
  ollamaPullProgress: OllamaPullProgressEvent | null;
  retryingParagraphIndex: number | null;

  init: () => Promise<void>;
  setDraftText: (text: string) => void;
  setTone: (tone: Tone) => void;
  setStrength: (strength: Strength) => void;
  setRoutingMode: (mode: RoutingMode) => void;
  setSelectedStyleProfileId: (id: string | null) => void;
  setProtectListText: (text: string) => void;
  setDiffMode: (mode: DiffMode) => void;
  setActiveTab: (tab: ActiveTab) => void;

  runHumanize: () => Promise<void>;
  cancelHumanize: () => Promise<void>;
  retryParagraph: (paragraphIndex: number, original: string) => Promise<void>;
  keepOriginalParagraph: (paragraphIndex: number) => void;

  saveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  addStyleProfile: (name: string, sample: string) => Promise<void>;
  deleteStyleProfile: (id: string) => Promise<void>;
  loadHistoryEntry: (entry: HistoryEntry) => void;
  clearHistory: () => Promise<void>;
  refreshKeyStatus: () => Promise<void>;
  refreshHardwareProfile: (override?: 'lite' | 'standard') => Promise<void>;
  refreshOllamaStatus: () => Promise<void>;
}

let draftSaveTimer: ReturnType<typeof setTimeout> | null = null;

function parseProtectList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  settings: null,
  draftText: '',
  tone: 'neutral',
  strength: 'balanced',
  routingMode: 'cloud_first',
  selectedStyleProfileId: null,
  protectListText: '',
  isRunning: false,
  progress: null,
  paragraphStatuses: {},
  result: null,
  error: null,
  diffMode: 'side_by_side',
  activeTab: 'editor',
  history: [],
  keyStatus: {},
  hardwareProfile: null,
  ollamaStatus: null,
  ollamaPullProgress: null,
  retryingParagraphIndex: null,

  init: async () => {
    if (get().initialized) return;
    if (!(window as { humanizer?: unknown }).humanizer) {
      set({
        initialized: true,
        error:
          'Desktop bridge (window.humanizer) is unavailable. Please run Humanizer inside the Electron desktop app.',
      });
      return;
    }
    try {
      const [settings, history, keyStatus, ollamaStatus] = await Promise.all([
        window.humanizer.getSettings(),
        window.humanizer.listHistory(),
        window.humanizer.getKeyStatus(),
        window.humanizer.getOllamaStatus().catch(() => ({ running: false, models: [] })),
      ]);

      const hardwareProfile = await window.humanizer
        .getHardwareProfile(settings.hardwareProfileOverride ?? undefined)
        .catch(() => null);

      set({
        initialized: true,
        settings,
        draftText: settings.autosavedDraft,
        routingMode: settings.localOnly ? 'local_only' : settings.routingDefault,
        protectListText: settings.protectList.join(', '),
        history,
        keyStatus,
        hardwareProfile,
        ollamaStatus,
      });

      window.humanizer.onHumanizeProgress((ev) => {
        set((state) => ({
          progress: ev,
          paragraphStatuses: {
            ...state.paragraphStatuses,
            [ev.paragraphIndex]: ev.status === 'flagged' ? 'flagged' : 'done',
          },
        }));
      });

      window.humanizer.onOllamaPullProgress((ev) => {
        set({ ollamaPullProgress: ev });
        if (ev.status === 'success') {
          void get().refreshOllamaStatus();
        }
      });
    } catch (err) {
      set({
        initialized: true,
        error: err instanceof Error ? err.message : 'Failed to initialize app',
      });
    }
  },

  setDraftText: (text) => {
    set({ draftText: text });
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      void window.humanizer.saveSettings({ autosavedDraft: text });
    }, 500);
  },

  setTone: (tone) => { set({ tone }); },
  setStrength: (strength) => { set({ strength }); },
  setRoutingMode: (routingMode) => { set({ routingMode }); },
  setSelectedStyleProfileId: (selectedStyleProfileId) => { set({ selectedStyleProfileId }); },
  setProtectListText: (protectListText) => {
    set({ protectListText });
    const list = parseProtectList(protectListText);
    void window.humanizer.saveSettings({ protectList: list });
  },
  setDiffMode: (diffMode) => { set({ diffMode }); },
  setActiveTab: (activeTab) => { set({ activeTab }); },

  runHumanize: async () => {
    const state = get();
    const trimmed = state.draftText.trim();
    if (!trimmed || state.isRunning) return;

    const styleProfile = state.settings?.styleProfiles.find(
      (p) => p.id === state.selectedStyleProfileId,
    );

    const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
    const initialStatuses: Record<number, ParagraphUiStatus> = {};
    paragraphs.forEach((_, idx) => {
      initialStatuses[idx] = idx === 0 ? 'rewriting' : 'queued';
    });

    set({
      isRunning: true,
      error: null,
      progress: { completed: 0, total: Math.max(1, paragraphs.length), paragraphIndex: 0, status: 'ok' },
      paragraphStatuses: initialStatuses,
    });

    try {
      const result = await window.humanizer.runHumanize({
        text: trimmed,
        tone: state.tone,
        strength: state.strength,
        routingMode: state.routingMode,
        styleSample: styleProfile?.sample,
        protectList: parseProtectList(state.protectListText),
        localOnly: state.settings?.localOnly ?? false,
      });

      const finalStatuses: Record<number, ParagraphUiStatus> = {};
      result.paragraphs.forEach((p) => {
        finalStatuses[p.index] = p.status === 'flagged' ? 'flagged' : 'done';
      });

      const history = await window.humanizer.listHistory();
      set({
        isRunning: false,
        result,
        paragraphStatuses: finalStatuses,
        history,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Humanize failed';
      set({
        isRunning: false,
        error: message,
      });
    }
  },

  cancelHumanize: async () => {
    await window.humanizer.cancelHumanize();
    set({ isRunning: false });
  },

  retryParagraph: async (paragraphIndex, original) => {
    const state = get();
    if (!state.result) return;
    set({ retryingParagraphIndex: paragraphIndex, error: null });

    const styleProfile = state.settings?.styleProfiles.find(
      (p) => p.id === state.selectedStyleProfileId,
    );

    try {
      const res = await window.humanizer.retryParagraph({
        paragraphIndex,
        original,
        tone: state.tone,
        strength: state.strength,
        routingMode: state.routingMode,
        styleSample: styleProfile?.sample,
        protectList: parseProtectList(state.protectListText),
        localOnly: state.settings?.localOnly ?? false,
      });

      if (res.paragraph) {
        const updatedParagraph: PipelineParagraphReport = res.paragraph;
        set((curr) => {
          if (!curr.result) return { retryingParagraphIndex: null };
          const nextParagraphs = curr.result.paragraphs.map((p) =>
            p.index === paragraphIndex ? updatedParagraph : p,
          );
          const nextRewritten = nextParagraphs.map((p) => p.rewritten).join('\n\n');
          const flaggedCount = nextParagraphs.filter((p) => p.status === 'flagged').length;
          return {
            retryingParagraphIndex: null,
            result: {
              ...curr.result,
              rewritten: nextRewritten,
              paragraphs: nextParagraphs,
              qualityReport: {
                ...curr.result.qualityReport,
                paragraphs: nextParagraphs,
                flaggedCount,
              },
            },
            paragraphStatuses: {
              ...curr.paragraphStatuses,
              [paragraphIndex]: updatedParagraph.status === 'flagged' ? 'flagged' : 'done',
            },
          };
        });
      } else {
        set({ retryingParagraphIndex: null });
      }
    } catch (err) {
      set({
        retryingParagraphIndex: null,
        error: err instanceof Error ? err.message : 'Retry failed',
      });
    }
  },

  keepOriginalParagraph: (paragraphIndex) => {
    set((curr) => {
      if (!curr.result) return curr;
      const nextParagraphs = curr.result.paragraphs.map((p) =>
        p.index === paragraphIndex
          ? { ...p, rewritten: p.original, status: 'ok' as const }
          : p,
      );
      const nextRewritten = nextParagraphs.map((p) => p.rewritten).join('\n\n');
      const flaggedCount = nextParagraphs.filter((p) => p.status === 'flagged').length;
      return {
        result: {
          ...curr.result,
          rewritten: nextRewritten,
          paragraphs: nextParagraphs,
          qualityReport: {
            ...curr.result.qualityReport,
            paragraphs: nextParagraphs,
            flaggedCount,
          },
        },
        paragraphStatuses: {
          ...curr.paragraphStatuses,
          [paragraphIndex]: 'done',
        },
      };
    });
  },

  saveSettings: async (partial) => {
    const next = await window.humanizer.saveSettings(partial);
    set({
      settings: next,
      routingMode: next.localOnly ? 'local_only' : next.routingDefault,
    });
  },

  addStyleProfile: async (name, sample) => {
    const current = get().settings?.styleProfiles ?? [];
    const newProfile: StyleProfile = {
      id: `${String(Date.now())}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      sample: sample.trim(),
      createdAt: Date.now(),
    };
    const next = await window.humanizer.saveSettings({
      styleProfiles: [...current, newProfile],
    });
    set({ settings: next, selectedStyleProfileId: newProfile.id });
  },

  deleteStyleProfile: async (id) => {
    const current = get().settings?.styleProfiles ?? [];
    const next = await window.humanizer.saveSettings({
      styleProfiles: current.filter((p) => p.id !== id),
    });
    set((curr) => ({
      settings: next,
      selectedStyleProfileId:
        curr.selectedStyleProfileId === id ? null : curr.selectedStyleProfileId,
    }));
  },

  loadHistoryEntry: (entry) => {
    const statuses: Record<number, ParagraphUiStatus> = {};
    entry.qualityReport.paragraphs.forEach((p) => {
      statuses[p.index] = p.status === 'flagged' ? 'flagged' : 'done';
    });
    set({
      draftText: entry.input,
      tone: entry.tone,
      strength: entry.strength,
      routingMode: entry.routingMode,
      result: {
        original: entry.input,
        rewritten: entry.output,
        paragraphs: entry.qualityReport.paragraphs,
        qualityReport: entry.qualityReport,
        totalDurationMs: entry.qualityReport.paragraphs.reduce(
          (acc, p) => acc + p.durationMs,
          0,
        ),
      },
      paragraphStatuses: statuses,
      activeTab: 'editor',
      error: null,
    });
  },

  clearHistory: async () => {
    await window.humanizer.clearHistory();
    set({ history: [] });
  },

  refreshKeyStatus: async () => {
    const keyStatus = await window.humanizer.getKeyStatus();
    set({ keyStatus });
  },

  refreshHardwareProfile: async (override) => {
    const hardwareProfile = await window.humanizer.getHardwareProfile(override);
    set({ hardwareProfile });
  },

  refreshOllamaStatus: async () => {
    const ollamaStatus = await window.humanizer.getOllamaStatus();
    set({ ollamaStatus });
  },
}));
