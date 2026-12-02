import type { LlmCallRequest, LlmCallResponse, LlmProvider } from '../types.js';
import { AuthError, ProviderServerError } from '../types.js';
import { fetchWithTimeout } from './http.js';

interface CloudflareResponse {
  success?: boolean;
  result?: {
    response?: string;
  };
}

function parseCloudflareCredentials(raw: string): { accountId: string; token: string } | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { accountId?: string; token?: string };
      if (parsed.accountId && parsed.token) {
        return { accountId: parsed.accountId, token: parsed.token };
      }
    } catch {
      return null;
    }
  }
  const sepIndex = trimmed.indexOf(':');
  if (sepIndex > 0 && sepIndex < trimmed.length - 1) {
    return {
      accountId: trimmed.slice(0, sepIndex),
      token: trimmed.slice(sepIndex + 1),
    };
  }
  return null;
}

export class CloudflareProvider implements LlmProvider {
  readonly id = 'cloudflare';
  readonly kind = 'cloud' as const;

  constructor(
    private readonly getApiKey: () => string | null,
    private readonly defaultModel = '@cf/meta/llama-3.1-8b-instruct',
  ) {}

  async call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    const rawKey = this.getApiKey();
    if (!rawKey) {
      throw new Error('Missing API key for provider cloudflare');
    }

    const creds = parseCloudflareCredentials(rawKey);
    if (!creds) {
      throw new AuthError('Invalid Cloudflare credentials format (expected accountId:token)', {
        providerId: this.id,
      });
    }

    const model = req.model ?? this.defaultModel;
    const startedAt = Date.now();
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(creds.accountId)}/ai/run/${model}`;

    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.token}`,
        },
        body: JSON.stringify({
          messages: req.messages,
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
        }),
      },
      {
        providerId: this.id,
        timeoutMs: req.timeoutMs,
        signal,
      },
    );

    const data = (await response.json()) as CloudflareResponse;
    const text = data.result?.response;
    if (!data.success || typeof text !== 'string') {
      throw new ProviderServerError('Invalid response payload from cloudflare', {
        providerId: this.id,
      });
    }

    return {
      text,
      providerId: this.id,
      model,
      durationMs: Date.now() - startedAt,
    };
  }
}
