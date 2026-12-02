import type { LlmCallRequest, LlmCallResponse, LlmProvider } from '../types.js';
import { callOpenAiCompatible } from './openAiCompatible.js';

export class GroqProvider implements LlmProvider {
  readonly id = 'groq';
  readonly kind = 'cloud' as const;

  constructor(
    private readonly getApiKey: () => string | null,
    private readonly defaultModel = 'llama-3.3-70b-versatile',
  ) {}

  call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse> {
    return callOpenAiCompatible(
      {
        providerId: this.id,
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        defaultModel: this.defaultModel,
        getApiKey: this.getApiKey,
      },
      req,
      signal,
    );
  }
}
