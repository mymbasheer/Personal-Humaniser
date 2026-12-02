import { spawn } from 'node:child_process';
import type { HardwareProfile } from '../hardware/profileDetector.js';
import { fetchWithTimeout } from '../providers/adapters/http.js';
import {
  ProviderServerError,
  type LlmCallRequest,
  type LlmCallResponse,
  type LlmProvider,
} from '../providers/types.js';

export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

const OLLAMA_NOT_RUNNING_MESSAGE =
  'Ollama is not running at http://127.0.0.1:11434. Install Ollama from https://ollama.com/download and start it, or add a free cloud API key (e.g., Gemini) in Settings.';

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  if (err.name === 'TypeError' || msg.includes('fetch failed') || msg.includes('econnrefused')) {
    return true;
  }
  const cause = (err as { cause?: { code?: string } }).cause;
  return cause?.code === 'ECONNREFUSED';
}

export interface OllamaModelInfo {
  name: string;
  size?: number;
  digest?: string;
  modified_at?: string;
  details?: Record<string, unknown>;
}

export interface OllamaStatusResult {
  running: boolean;
  models: OllamaModelInfo[];
}

export interface OllamaStartResult {
  started: boolean;
  error?: string;
}

export interface OllamaPullProgress {
  status: string;
  completed?: number;
  total?: number;
}

interface OllamaTagsResponse {
  models?: OllamaModelInfo[];
}

interface OllamaChatResponse {
  model?: string;
  message?: {
    role?: string;
    content?: string;
  };
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
}

export async function checkOllamaRunning(
  baseUrl = DEFAULT_OLLAMA_BASE_URL,
  timeoutMs = 2000,
): Promise<OllamaStatusResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return { running: false, models: [] };
    }
    const data = (await response.json()) as OllamaTagsResponse;
    return {
      running: true,
      models: Array.isArray(data.models) ? data.models : [],
    };
  } catch {
    return { running: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

export function startOllama(): Promise<OllamaStartResult> {
  return new Promise((resolve) => {
    try {
      const child = spawn('ollama', ['serve'], {
        detached: true,
        stdio: 'ignore',
      });

      let settled = false;
      child.once('error', (err) => {
        if (settled) return;
        settled = true;
        resolve({
          started: false,
          error: err.message,
        });
      });

      child.once('spawn', () => {
        if (settled) return;
        settled = true;
        child.unref();
        resolve({ started: true });
      });
    } catch (err) {
      resolve({
        started: false,
        error: err instanceof Error ? err.message : 'Failed to start Ollama',
      });
    }
  });
}

export async function pullModel(
  modelName: string,
  onProgress: (progress: OllamaPullProgress) => void,
  signal?: AbortSignal,
  baseUrl = DEFAULT_OLLAMA_BASE_URL,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelName, stream: true }),
      signal,
    });
  } catch (err) {
    if (isNetworkFetchError(err)) {
      throw new Error(OLLAMA_NOT_RUNNING_MESSAGE);
    }
    throw err;
  }

  if (!response.ok) {
    throw new ProviderServerError(`Ollama pull failed with HTTP ${String(response.status)}`, {
      status: response.status,
      providerId: 'ollama',
    });
  }

  if (!response.body) {
    throw new ProviderServerError('Ollama pull response has no body', {
      providerId: 'ollama',
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const emitLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const parsed = JSON.parse(trimmed) as OllamaPullProgress & { error?: string };
    if (parsed.error) {
      throw new ProviderServerError(parsed.error, { providerId: 'ollama' });
    }
    onProgress({
      status: parsed.status,
      completed: parsed.completed,
      total: parsed.total,
    });
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      emitLine(line);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    emitLine(buffer);
  }
}

export interface OllamaProviderOptions {
  baseUrl?: string;
  defaultModel?: string;
  getProfile?: () => Pick<HardwareProfile, 'ollamaNumCtx' | 'ollamaKeepAlive'>;
}

export class OllamaProvider implements LlmProvider {
  readonly id = 'ollama';
  readonly kind = 'local' as const;

  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly getProfile: () => Pick<HardwareProfile, 'ollamaNumCtx' | 'ollamaKeepAlive'>;

  constructor(options: OllamaProviderOptions = {}) {
    this.baseUrl = options.baseUrl ?? DEFAULT_OLLAMA_BASE_URL;
    this.defaultModel = options.defaultModel ?? 'llama3.2:3b';
    this.getProfile =
      options.getProfile ??
      (() => ({
        ollamaNumCtx: 4096,
        ollamaKeepAlive: '0',
      }));
  }

  async call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    const model = req.model ?? this.defaultModel;
    const profile = this.getProfile();
    const keepAlive = profile.ollamaKeepAlive === '0' ? 0 : profile.ollamaKeepAlive;
    const startedAt = Date.now();

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${this.baseUrl}/api/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: req.messages,
            stream: false,
            options: {
              temperature: req.temperature,
              num_ctx: profile.ollamaNumCtx,
              num_predict: req.maxTokens,
            },
            keep_alive: keepAlive,
          }),
        },
        {
          providerId: this.id,
          timeoutMs: req.timeoutMs ?? 60_000,
          signal,
        },
      );
    } catch (err) {
      if (isNetworkFetchError(err)) {
        throw new Error(OLLAMA_NOT_RUNNING_MESSAGE);
      }
      throw err;
    }

    const data = (await response.json()) as OllamaChatResponse;
    const text = data.message?.content;
    if (typeof text !== 'string') {
      throw new ProviderServerError('Invalid response payload from ollama', {
        providerId: this.id,
      });
    }

    const durationMs = Date.now() - startedAt;
    const outputTokens = data.eval_count;
    let tokensPerSec: number | undefined;

    if (
      typeof data.eval_count === 'number' &&
      typeof data.eval_duration === 'number' &&
      data.eval_duration > 0
    ) {
      tokensPerSec = data.eval_count / (data.eval_duration / 1e9);
    } else if (typeof outputTokens === 'number' && outputTokens > 0 && durationMs > 0) {
      tokensPerSec = outputTokens / (durationMs / 1000);
    }

    return {
      text,
      providerId: this.id,
      model: data.model ?? model,
      usage:
        data.prompt_eval_count !== undefined || data.eval_count !== undefined
          ? {
              inputTokens: data.prompt_eval_count,
              outputTokens: data.eval_count,
            }
          : undefined,
      durationMs,
      tokensPerSec,
    };
  }
}
