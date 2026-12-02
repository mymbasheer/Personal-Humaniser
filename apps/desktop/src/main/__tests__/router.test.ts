import type { ProviderConfig } from '@humaniser/core';
import { describe, expect, it, vi } from 'vitest';
import { CircuitBreaker } from '../providers/circuitBreaker.js';
import { RateBudgetTracker } from '../providers/rateBudget.js';
import { ProviderRouter } from '../providers/router.js';
import {
  AllProvidersCoolingDownError,
  AuthError,
  RateLimitError,
  type LlmCallRequest,
  type LlmProvider,
} from '../providers/types.js';

function makeConfig(id: string, kind: 'cloud' | 'local', priority: number): ProviderConfig {
  return {
    id,
    name: id,
    enabled: true,
    kind,
    priority,
    model: `${id}-model`,
    maxInputTokens: 4096,
    maxOutputTokens: 1024,
    requestsPerMin: 60,
    requestsPerDay: 1000,
  };
}

const sampleReq: LlmCallRequest = {
  messages: [{ role: 'user', content: 'Hello' }],
};

describe('ProviderRouter', () => {
  it('applies cooldown on 429 with Retry-After and fails over to next provider', async () => {
    let nowMs = 1_000_000;
    const p1Call = vi.fn().mockRejectedValue(new RateLimitError('429', { retryAfterMs: 10_000 }));
    const p1: LlmProvider = {
      id: 'gemini',
      kind: 'cloud',
      call: p1Call,
    };
    const p2: LlmProvider = {
      id: 'groq',
      kind: 'cloud',
      call: vi.fn().mockResolvedValue({
        text: 'ok from groq',
        providerId: 'groq',
        model: 'groq-model',
        durationMs: 12,
      }),
    };

    const router = new ProviderRouter(
      [
        { config: makeConfig('gemini', 'cloud', 1), provider: p1 },
        { config: makeConfig('groq', 'cloud', 2), provider: p2 },
      ],
      {
        hasKey: () => true,
        now: () => nowMs,
      },
    );

    const res1 = await router.call(sampleReq, { routingMode: 'cloud_first', localOnly: false });
    expect(res1.providerId).toBe('groq');
    expect(p1Call).toHaveBeenCalledTimes(1);

    // Second call within 10_000ms should skip gemini due to cooldown
    nowMs += 2_000;
    const res2 = await router.call(sampleReq, { routingMode: 'cloud_first', localOnly: false });
    expect(res2.providerId).toBe('groq');
    expect(p1Call).toHaveBeenCalledTimes(1);
  });

  it('fails over on AuthError (invalid key)', async () => {
    const p1: LlmProvider = {
      id: 'gemini',
      kind: 'cloud',
      call: vi.fn().mockRejectedValue(new AuthError('Invalid key', { status: 401 })),
    };
    const p2: LlmProvider = {
      id: 'mistral',
      kind: 'cloud',
      call: vi.fn().mockResolvedValue({
        text: 'ok from mistral',
        providerId: 'mistral',
        model: 'mistral-model',
        durationMs: 10,
      }),
    };

    const router = new ProviderRouter(
      [
        { config: makeConfig('gemini', 'cloud', 1), provider: p1 },
        { config: makeConfig('mistral', 'cloud', 2), provider: p2 },
      ],
      { hasKey: () => true },
    );

    const res = await router.call(sampleReq, { routingMode: 'cloud_first', localOnly: false });
    expect(res.providerId).toBe('mistral');
  });

  it('cancels in-flight call on AbortSignal without failing over', async () => {
    const controller = new AbortController();
    const p1: LlmProvider = {
      id: 'gemini',
      kind: 'cloud',
      call: vi.fn().mockImplementation(() => {
        controller.abort();
        return Promise.reject(new DOMException('Aborted', 'AbortError'));
      }),
    };
    const p2Call = vi.fn();
    const p2: LlmProvider = {
      id: 'groq',
      kind: 'cloud',
      call: p2Call,
    };

    const router = new ProviderRouter(
      [
        { config: makeConfig('gemini', 'cloud', 1), provider: p1 },
        { config: makeConfig('groq', 'cloud', 2), provider: p2 },
      ],
      { hasKey: () => true },
    );

    await expect(
      router.call(sampleReq, {
        routingMode: 'cloud_first',
        localOnly: false,
        signal: controller.signal,
      }),
    ).rejects.toThrow();

    expect(p2Call).not.toHaveBeenCalled();
  });

  it('opens circuit breaker after consecutive failures and throws AllProvidersCoolingDownError', async () => {
    const nowMs = 5_000_000;
    const p1: LlmProvider = {
      id: 'gemini',
      kind: 'cloud',
      call: vi.fn().mockRejectedValue(new RateLimitError('429', { retryAfterMs: 1000 })),
    };

    const circuitBreaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 60_000 });
    const router = new ProviderRouter([{ config: makeConfig('gemini', 'cloud', 1), provider: p1 }], {
      hasKey: () => true,
      circuitBreaker,
      rateBudget: new RateBudgetTracker(),
      now: () => nowMs,
    });

    await expect(
      router.call(sampleReq, { routingMode: 'cloud_first', localOnly: false }),
    ).rejects.toBeInstanceOf(AllProvidersCoolingDownError);

    expect(circuitBreaker.isOpen('gemini', nowMs)).toBe(false);
    // Simulate a second failure to trip circuit breaker
    circuitBreaker.recordFailure('gemini', nowMs);
    expect(circuitBreaker.isOpen('gemini', nowMs)).toBe(true);
  });
});
