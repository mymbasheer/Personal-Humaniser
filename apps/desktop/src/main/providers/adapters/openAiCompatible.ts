import type { LlmCallRequest, LlmCallResponse } from '../types.js';
import { ProviderServerError } from '../types.js';
import { fetchWithTimeout } from './http.js';

interface OpenAiChatResponse {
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

export interface OpenAiCompatibleOptions {
  providerId: string;
  endpoint: string;
  defaultModel: string;
  getApiKey: () => string | null;
  extraHeaders?: Record<string, string>;
}

export async function callOpenAiCompatible(
  opts: OpenAiCompatibleOptions,
  req: LlmCallRequest,
  signal?: AbortSignal,
): Promise<LlmCallResponse> {
  const apiKey = opts.getApiKey();
  if (!apiKey) {
    throw new Error(`Missing API key for provider ${opts.providerId}`);
  }

  const model = req.model ?? opts.defaultModel;
  const startedAt = Date.now();

  const response = await fetchWithTimeout(
    opts.endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...opts.extraHeaders,
      },
      body: JSON.stringify({
        model,
        messages: req.messages,
        temperature: req.temperature,
        max_tokens: req.maxTokens,
      }),
    },
    {
      providerId: opts.providerId,
      timeoutMs: req.timeoutMs,
      signal,
    },
  );

  const data = (await response.json()) as OpenAiChatResponse;
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== 'string') {
    throw new ProviderServerError(`Invalid response payload from ${opts.providerId}`, {
      providerId: opts.providerId,
    });
  }

  return {
    text,
    providerId: opts.providerId,
    model: data.model ?? model,
    usage: data.usage
      ? {
          inputTokens: data.usage.prompt_tokens,
          outputTokens: data.usage.completion_tokens,
        }
      : undefined,
    durationMs: Date.now() - startedAt,
  };
}
