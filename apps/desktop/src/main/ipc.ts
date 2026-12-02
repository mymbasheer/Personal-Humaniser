import { app, ipcMain } from 'electron';
import {
  runHumanizePipeline,
  type PipelineResponse,
  type StockPhraseRule,
} from '@humaniser/core';
import { z } from 'zod';
import { checkLocalMemoryStatus, detectHardwareProfile } from './hardware/profileDetector.js';
import { addHistoryEntry, clearHistory, listHistory } from './historyStore.js';
import { checkOllamaRunning, OllamaProvider, pullModel, startOllama } from './local/ollama.js';
import { CloudflareProvider } from './providers/adapters/cloudflare.js';
import { GeminiProvider } from './providers/adapters/gemini.js';
import { GroqProvider } from './providers/adapters/groq.js';
import { MistralProvider } from './providers/adapters/mistral.js';
import { OpenRouterProvider } from './providers/adapters/openrouter.js';
import {
  deleteKey,
  getKeyForMainProcess,
  getKeyStatus,
  hasKey,
  setKey,
} from './providers/keyStore.js';
import { ProviderRouter, type ProviderEntry } from './providers/router.js';
import type { LlmProvider } from './providers/types.js';
import {
  exportSettingsJson,
  getSettings,
  importSettingsJson,
  PartialAppSettingsSchema,
  saveSettings,
  type AppSettings,
} from './settingsStore.js';
import { EmbeddingClient } from './workers/embeddingClient.js';

const DEFAULT_PROVIDER_IDS = ['gemini', 'groq', 'openrouter', 'cloudflare', 'mistral'];

const PingRequestSchema = z
  .object({
    message: z.string().max(256).optional(),
  })
  .optional();

const SetKeySchema = z.object({
  providerId: z.string().min(1).max(64),
  secret: z.string().min(1).max(512),
});

const DeleteKeySchema = z.object({
  providerId: z.string().min(1).max(64),
});

const KeyStatusSchema = z
  .object({
    providerIds: z.array(z.string().min(1).max(64)).optional(),
  })
  .optional();

const TestProviderSchema = z.object({
  providerId: z.string().min(1).max(64),
});

const OllamaPullSchema = z.object({
  modelName: z.string().min(1).max(200),
});

const HardwareProfileOverrideSchema = z
  .object({
    override: z.enum(['lite', 'standard']).optional(),
  })
  .optional();

const HumanizeRunSchema = z.object({
  text: z.string().min(1).max(100_000),
  tone: z.enum(['casual', 'neutral', 'professional', 'academic']),
  strength: z.enum(['light', 'balanced', 'strong']),
  routingMode: z.enum(['cloud_first', 'local_first', 'local_only']),
  styleSample: z.string().max(10_000).optional(),
  protectList: z.array(z.string().max(200)).max(200).optional(),
  localOnly: z.boolean().optional(),
});

const HumanizeRetryParagraphSchema = z.object({
  paragraphIndex: z.number().int().min(0),
  original: z.string().min(1).max(30_000),
  tone: z.enum(['casual', 'neutral', 'professional', 'academic']),
  strength: z.enum(['light', 'balanced', 'strong']),
  routingMode: z.enum(['cloud_first', 'local_first', 'local_only']),
  styleSample: z.string().max(10_000).optional(),
  protectList: z.array(z.string().max(200)).max(200).optional(),
  localOnly: z.boolean().optional(),
});

const ImportSettingsSchema = z.object({
  json: z.string().min(2).max(200_000),
});

const DEFAULT_STOCK_PHRASES: StockPhraseRule[] = [
  { phrase: 'delve into', action: 'replace', replacements: ['explore'] },
  { phrase: 'in today’s fast-paced world', action: 'replace', replacements: ['today'] },
  { phrase: "in today's fast-paced world", action: 'replace', replacements: ['today'] },
  { phrase: 'it is important to note that', action: 'replace', replacements: ['note that'] },
  { phrase: 'in conclusion', action: 'replace', replacements: ['finally'] },
  { phrase: 'moreover', action: 'replace', replacements: ['also'] },
  { phrase: 'furthermore', action: 'replace', replacements: ['beyond that'] },
  { phrase: 'tapestry', action: 'replace', replacements: ['mix'] },
  { phrase: 'testament to', action: 'replace', replacements: ['sign of'] },
  { phrase: 'ever-evolving', action: 'replace', replacements: ['changing'] },
];

let activeHumanizeAbortController: AbortController | null = null;

function buildRouter(
  settings: AppSettings,
  hardwareProfile: { ollamaNumCtx: number; ollamaKeepAlive: string },
): ProviderRouter {
  const entries: ProviderEntry[] = [];
  const cloudIds = ['gemini', 'groq', 'openrouter', 'cloudflare', 'mistral'] as const;

  for (const id of cloudIds) {
    const cfg = settings.providers[id];
    if (!cfg?.enabled) continue;
    const provider = createProviderForTest(id);
    if (!provider) continue;
    entries.push({
      config: {
        id,
        name: id,
        kind: 'cloud',
        enabled: cfg.enabled,
        priority: cfg.priority,
        model: cfg.modelId,
        maxInputTokens: 32_000,
        maxOutputTokens: 4096,
        requestsPerMin: 30,
        requestsPerDay: 1000,
      },
      provider,
    });
  }

  const ollamaCfg = settings.providers.ollama;
  if (ollamaCfg?.enabled ?? true) {
    const modelId = ollamaCfg?.modelId ?? 'llama3.2:3b';
    entries.push({
      config: {
        id: 'ollama',
        name: 'Ollama',
        kind: 'local',
        enabled: true,
        priority: ollamaCfg?.priority ?? 10,
        model: modelId,
        maxInputTokens: 8192,
        maxOutputTokens: 2048,
        requestsPerMin: 120,
        requestsPerDay: 10_000,
      },
      provider: new OllamaProvider({
        defaultModel: modelId,
        getProfile: () => hardwareProfile,
      }),
    });
  }

  return new ProviderRouter(entries, { hasKey });
}

function summarizeRoute(response: PipelineResponse): string {
  const routes = new Set(
    response.paragraphs.map((p) =>
      p.routeKind === 'local' ? `Local (${p.model})` : `Cloud (${p.providerId})`,
    ),
  );
  return routes.size > 0 ? Array.from(routes).join(', ') : 'Unknown';
}

function createProviderForTest(providerId: string): LlmProvider | null {
  const getter = (): string | null => getKeyForMainProcess(providerId);
  switch (providerId) {
    case 'gemini':
      return new GeminiProvider(getter);
    case 'groq':
      return new GroqProvider(getter);
    case 'openrouter':
      return new OpenRouterProvider(getter);
    case 'cloudflare':
      return new CloudflareProvider(getter);
    case 'mistral':
      return new MistralProvider(getter);
    default:
      return null;
  }
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: NodeJS.Platform;
}

export function registerIpcHandlers(): void {
  ipcMain.handle('app:ping', (_event, rawPayload: unknown) => {
    const parsed = PingRequestSchema.parse(rawPayload);
    return {
      ok: true,
      echo: parsed?.message ?? 'pong',
      timestamp: Date.now(),
    };
  });

  ipcMain.handle('app:getInfo', (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
    };
  });

  ipcMain.handle('keys:set', (_event, rawPayload: unknown) => {
    const { providerId, secret } = SetKeySchema.parse(rawPayload);
    setKey(providerId, secret);
    return { ok: true };
  });

  ipcMain.handle('keys:delete', (_event, rawPayload: unknown) => {
    const { providerId } = DeleteKeySchema.parse(rawPayload);
    deleteKey(providerId);
    return { ok: true };
  });

  ipcMain.handle('keys:status', (_event, rawPayload: unknown) => {
    const parsed = KeyStatusSchema.parse(rawPayload);
    return getKeyStatus(parsed?.providerIds ?? DEFAULT_PROVIDER_IDS);
  });

  ipcMain.handle('providers:test', async (_event, rawPayload: unknown) => {
    const { providerId } = TestProviderSchema.parse(rawPayload);
    if (!hasKey(providerId)) {
      return { ok: false, error: `No API key configured for ${providerId}` };
    }
    const provider = createProviderForTest(providerId);
    if (!provider) {
      return { ok: false, error: `Unknown provider: ${providerId}` };
    }
    try {
      const res = await provider.call({
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        maxTokens: 8,
        timeoutMs: 15_000,
      });
      return { ok: true, latencyMs: res.durationMs };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Provider test failed';
      return { ok: false, error: message };
    }
  });

  ipcMain.handle('ollama:status', () => {
    return checkOllamaRunning();
  });

  ipcMain.handle('ollama:start', () => {
    return startOllama();
  });

  ipcMain.handle('ollama:pull', async (event, rawPayload: unknown) => {
    const { modelName } = OllamaPullSchema.parse(rawPayload);
    await pullModel(modelName, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('ollama:pullProgress', { modelName, ...progress });
      }
    });
    return { ok: true };
  });

  ipcMain.handle('hardware:getProfile', (_event, rawPayload: unknown) => {
    const parsed = HardwareProfileOverrideSchema.parse(rawPayload);
    return detectHardwareProfile(parsed?.override);
  });

  ipcMain.handle('hardware:checkMemory', async (_event, rawPayload: unknown) => {
    const parsed = HardwareProfileOverrideSchema.parse(rawPayload);
    const detected = await detectHardwareProfile(parsed?.override);
    return checkLocalMemoryStatus(detected.profile);
  });

  ipcMain.handle('humanize:run', async (event, rawPayload: unknown) => {
    const payload = HumanizeRunSchema.parse(rawPayload);
    const settings = getSettings();
    const detected = await detectHardwareProfile(settings.hardwareProfileOverride ?? undefined);
    const router = buildRouter(settings, detected.profile);
    const embeddingClient = new EmbeddingClient({
      minFreeRamMbForEmbeddings: detected.profile.minFreeRamMbForEmbeddings,
    });

    if (activeHumanizeAbortController) {
      activeHumanizeAbortController.abort();
    }
    const controller = new AbortController();
    activeHumanizeAbortController = controller;

    const effectiveLocalOnly = payload.localOnly ?? settings.localOnly;
    const effectiveRouting = effectiveLocalOnly ? 'local_only' : payload.routingMode;

    const cloudIds = ['gemini', 'groq', 'openrouter', 'cloudflare', 'mistral'] as const;
    const hasConfiguredCloud = cloudIds.some(
      (id) => Boolean(settings.providers[id]?.enabled) && hasKey(id),
    );
    if (!hasConfiguredCloud) {
      const ollamaStatus = await checkOllamaRunning();
      if (!ollamaStatus.running) {
        throw new Error(
          'No AI provider is configured yet. Open Settings to add a free API key (e.g., Gemini from https://aistudio.google.com/apikey), or install & start Ollama (https://ollama.com/download) for local mode.',
        );
      }
    }

    try {
      const result = await runHumanizePipeline(
        {
          text: payload.text,
          tone: payload.tone,
          strength: payload.strength,
          routing: effectiveRouting,
          hardwareProfile: detected.profile.id,
        },
        {
          callLlm: async (params) => {
            const res = await router.call(
              {
                messages: [
                  { role: 'system', content: params.system },
                  { role: 'user', content: params.user },
                ],
                temperature: params.temperature,
                maxTokens: params.maxTokens,
              },
              {
                routingMode: effectiveRouting,
                localOnly: effectiveLocalOnly,
                signal: params.signal ?? controller.signal,
              },
            );
            return {
              text: res.text,
              providerId: res.providerId,
              model: res.model,
              routeKind: res.providerId === 'ollama' ? 'local' : 'cloud',
            };
          },
          stockPhrases: DEFAULT_STOCK_PHRASES,
          computeEmbeddingSimilarity: (a, b) => embeddingClient.computeSimilarity(a, b),
          pass2OnLocal: detected.profile.pass2OnLocal,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send('humanize:progress', progress);
            }
          },
        },
      );

      addHistoryEntry({
        route: summarizeRoute(result),
        tone: payload.tone,
        strength: payload.strength,
        routingMode: effectiveRouting,
        input: payload.text,
        output: result.rewritten,
        qualityReport: result.qualityReport,
      });

      return result;
    } finally {
      if (activeHumanizeAbortController === controller) {
        activeHumanizeAbortController = null;
      }
    }
  });

  ipcMain.handle('humanize:cancel', () => {
    if (activeHumanizeAbortController) {
      activeHumanizeAbortController.abort();
      activeHumanizeAbortController = null;
      return { cancelled: true };
    }
    return { cancelled: false };
  });

  ipcMain.handle('humanize:retryParagraph', async (_event, rawPayload: unknown) => {
    const payload = HumanizeRetryParagraphSchema.parse(rawPayload);
    const settings = getSettings();
    const detected = await detectHardwareProfile(settings.hardwareProfileOverride ?? undefined);
    const router = buildRouter(settings, detected.profile);
    const embeddingClient = new EmbeddingClient({
      minFreeRamMbForEmbeddings: detected.profile.minFreeRamMbForEmbeddings,
    });

    const effectiveLocalOnly = payload.localOnly ?? settings.localOnly;
    const effectiveRouting = effectiveLocalOnly ? 'local_only' : payload.routingMode;

    const result = await runHumanizePipeline(
      {
        text: payload.original,
        tone: payload.tone,
        strength: payload.strength,
        routing: effectiveRouting,
        hardwareProfile: detected.profile.id,
      },
      {
        callLlm: async (params) => {
          const res = await router.call(
            {
              messages: [
                { role: 'system', content: params.system },
                { role: 'user', content: params.user },
              ],
              temperature: params.temperature,
              maxTokens: params.maxTokens,
            },
            {
              routingMode: effectiveRouting,
              localOnly: effectiveLocalOnly,
              signal: params.signal,
            },
          );
          return {
            text: res.text,
            providerId: res.providerId,
            model: res.model,
            routeKind: res.providerId === 'ollama' ? 'local' : 'cloud',
          };
        },
        stockPhrases: DEFAULT_STOCK_PHRASES,
        computeEmbeddingSimilarity: (a, b) => embeddingClient.computeSimilarity(a, b),
        pass2OnLocal: detected.profile.pass2OnLocal,
      },
    );

    const first = result.paragraphs[0];
    return {
      paragraph: first
        ? { ...first, index: payload.paragraphIndex }
        : null,
    };
  });

  ipcMain.handle('settings:get', () => {
    return getSettings();
  });

  ipcMain.handle('settings:save', (_event, rawPayload: unknown) => {
    const partial = PartialAppSettingsSchema.parse(rawPayload);
    return saveSettings(partial);
  });

  ipcMain.handle('settings:export', () => {
    return { json: exportSettingsJson() };
  });

  ipcMain.handle('settings:import', (_event, rawPayload: unknown) => {
    const { json } = ImportSettingsSchema.parse(rawPayload);
    return importSettingsJson(json);
  });

  ipcMain.handle('history:list', () => {
    return listHistory();
  });

  ipcMain.handle('history:clear', () => {
    clearHistory();
    return { ok: true };
  });
}
