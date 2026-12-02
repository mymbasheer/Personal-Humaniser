import type { LlmCallRequest, LlmCallResponse, LlmProvider } from '../types.js';
import { callOpenAiCompatible } from './openAiCompatible.js';

export class MistralProvider implements LlmProvider {
  readonly id = 'mistral';
  readonly kind = 'cloud' as const;

  constructor(
    private readonly getApiKey: () => string | null,
    private readonly defaultModel = 'mistral-small-latest',
  ) {}

  call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    return callOpenAiCompatible(
      {
        providerId: this.id,
        endpoint: 'https://api.mistral.ai/v1/chat/completions',
        defaultModel: this.defaultModel,
        getApiKey: this.getApiKey,
      },
      req,
      signal,
    );
  }
}
