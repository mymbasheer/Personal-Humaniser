import { fetchWithTimeout } from '../providers/adapters/http.js';
import {
  ProviderServerError,
  type LlmCallRequest,
  type LlmCallResponse,
  type LlmProvider,
} from '../providers/types.js';

export const DEFAULT_OPENAI_COMPAT_LOCAL_URL = 'http://127.0.0.1:1234/v1/chat/completions';

interface OpenAiCompatChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

export interface OpenAiCompatLocalOptions {
  id?: string;
  baseUrl?: string;
  defaultModel?: string;
  apiKey?: string;
}

export class OpenAiCompatLocalProvider implements LlmProvider {
  readonly id: string;
  readonly kind = 'local' as const;

  private readonly endpoint: string;
  private readonly defaultModel: string;
  private readonly apiKey?: string;

  constructor(options: OpenAiCompatLocalOptions = {}) {
    this.id = options.id ?? 'openai-compat-local';
    this.endpoint = options.baseUrl ?? DEFAULT_OPENAI_COMPAT_LOCAL_URL;
    this.defaultModel = options.defaultModel ?? 'local-model';
    this.apiKey = options.apiKey;
  }

  async call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    const model = req.model ?? this.defaultModel;
    const startedAt = Date.now();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const response = await fetchWithTimeout(
      this.endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: req.messages,
          temperature: req.temperature,
          max_tokens: req.maxTokens,
        }),
      },
      {
        providerId: this.id,
        timeoutMs: req.timeoutMs ?? 60_000,
        signal,
      },
    );

    const data = (await response.json()) as OpenAiCompatChatResponse;
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== 'string') {
      throw new ProviderServerError(`Invalid response payload from ${this.id}`, {
        providerId: this.id,
      });
    }

    const durationMs = Date.now() - startedAt;
    const outputTokens = data.usage?.completion_tokens;
    const tokensPerSec =
      typeof outputTokens === 'number' && outputTokens > 0 && durationMs > 0
        ? outputTokens / (durationMs / 1000)
        : undefined;

    return {
      text,
      providerId: this.id,
      model: data.model ?? model,
      usage: data.usage
        ? {
            inputTokens: data.usage.prompt_tokens,
            outputTokens: data.usage.completion_tokens,
          }
        : undefined,
      durationMs,
      tokensPerSec,
    };
  }
}
