import type { LlmCallRequest, LlmCallResponse, LlmProvider } from '../types.js';
import { callOpenAiCompatible } from './openAiCompatible.js';

export class OpenRouterProvider implements LlmProvider {
  readonly id = 'openrouter';
  readonly kind = 'cloud' as const;

  constructor(
    private readonly getApiKey: () => string | null,
    private readonly defaultModel = 'meta-llama/llama-3.3-70b-instruct:free',
  ) {
    if (!defaultModel.endsWith(':free')) {
      throw new Error('OpenRouterProvider only supports :free-tagged models');
    }
  }

  call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    const model = req.model ?? this.defaultModel;
    if (!model.endsWith(':free')) {
      return Promise.reject(
        new Error('OpenRouterProvider only supports :free-tagged models'),
      );
    }

    return callOpenAiCompatible(
      {
        providerId: this.id,
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        defaultModel: this.defaultModel,
        getApiKey: this.getApiKey,
      },
      { ...req, model },
      signal,
    );
  }
}
