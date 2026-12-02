import type { RoutingMode } from '@humaniser/core';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCallRequest {
  messages: LlmMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LlmCallResponse {
  text: string;
  providerId: string;
  model: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
  durationMs: number;
  tokensPerSec?: number;
}

export interface LlmProvider {
  id: string;
  kind: 'cloud' | 'local';
  call(req: LlmCallRequest, signal?: AbortSignal): Promise<LlmCallResponse>;
}

export class RateLimitError extends Error {
  readonly retryAfterMs?: number;
  readonly providerId?: string;

  constructor(message: string, options?: { retryAfterMs?: number; providerId?: string }) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterMs = options?.retryAfterMs;
    this.providerId = options?.providerId;
  }
}

export class ProviderServerError extends Error {
  readonly status?: number;
  readonly providerId?: string;

  constructor(message: string, options?: { status?: number; providerId?: string }) {
    super(message);
    this.name = 'ProviderServerError';
    this.status = options?.status;
    this.providerId = options?.providerId;
  }
}

export class TimeoutError extends Error {
  readonly providerId?: string;
  readonly timeoutMs?: number;

  constructor(message: string, options?: { providerId?: string; timeoutMs?: number }) {
    super(message);
    this.name = 'TimeoutError';
    this.providerId = options?.providerId;
    this.timeoutMs = options?.timeoutMs;
  }
}

export class AuthError extends Error {
  readonly status?: number;
  readonly providerId?: string;

  constructor(message: string, options?: { status?: number; providerId?: string }) {
    super(message);
    this.name = 'AuthError';
    this.status = options?.status;
    this.providerId = options?.providerId;
  }
}

export class RouteBlockedError extends Error {
  readonly providerKind: 'cloud' | 'local';
  readonly routingMode: RoutingMode;
  readonly localOnly: boolean;

  constructor(providerKind: 'cloud' | 'local', routingMode: RoutingMode, localOnly: boolean) {
    super(
      `Route blocked: cannot call ${providerKind} provider when routingMode=${routingMode} and localOnly=${String(localOnly)}`,
    );
    this.name = 'RouteBlockedError';
    this.providerKind = providerKind;
    this.routingMode = routingMode;
    this.localOnly = localOnly;
  }
}

export class AllProvidersCoolingDownError extends Error {
  readonly nextAvailableMs: number;

  constructor(nextAvailableMs: number) {
    super(`All allowed providers are cooling down. Next available in ${String(nextAvailableMs)}ms`);
    this.name = 'AllProvidersCoolingDownError';
    this.nextAvailableMs = nextAvailableMs;
  }
}
