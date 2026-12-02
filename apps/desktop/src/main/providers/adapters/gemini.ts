import type { LlmCallRequest, LlmCallResponse, LlmProvider } from '../types.js';
import { ProviderServerError } from '../types.js';
import { fetchWithTimeout } from './http.js';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

export class GeminiProvider implements LlmProvider {
  readonly id = 'gemini';
  readonly kind = 'cloud' as const;

  constructor(
    private readonly getApiKey: () => string | null,
    private readonly defaultModel = 'gemini-2.0-flash',
  ) {}

  async call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('Missing API key for provider gemini');
    }

    const model = req.model ?? this.defaultModel;
    const startedAt = Date.now();

    const systemInstruction = req.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');

    const contents = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { maxOutputTokens: req.maxTokens } : {}),
      },
    };

    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      },
      {
        providerId: this.id,
        timeoutMs: req.timeoutMs,
        signal,
      },
    );

    const data = (await response.json()) as GeminiResponse;
    const text = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('');

    if (!text) {
      throw new ProviderServerError('Invalid response payload from gemini', {
        providerId: this.id,
      });
    }

    return {
      text,
      providerId: this.id,
      model,
      usage: data.usageMetadata
        ? {
            inputTokens: data.usageMetadata.promptTokenCount,
            outputTokens: data.usageMetadata.candidatesTokenCount,
          }
        : undefined,
      durationMs: Date.now() - startedAt,
    };
  }
}
