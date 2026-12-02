import type { ProviderConfig, RoutingMode } from '@humaniser/core';
import { assertRouteAllowed } from './assertRouteAllowed.js';
import { CircuitBreaker } from './circuitBreaker.js';
import { RateBudgetTracker } from './rateBudget.js';
import type { LlmCallRequest, LlmCallResponse, LlmProvider } from './types.js';
import {
  AllProvidersCoolingDownError,
  AuthError,
  ProviderServerError,
  RateLimitError,
  TimeoutError,
} from './types.js';

export interface ProviderEntry {
  config: ProviderConfig;
  provider: LlmProvider;
}

export interface RouterCallOptions {
  routingMode: RoutingMode;
  localOnly: boolean;
  excludedProviderIds?: Set<string>;
  signal?: AbortSignal;
}

export interface ProviderRouterDeps {
  hasKey: (providerId: string) => boolean;
  rateBudget?: RateBudgetTracker;
  circuitBreaker?: CircuitBreaker;
  now?: () => number;
  baseBackoffMs?: number;
}

export class ProviderRouter {
  private readonly entries: ProviderEntry[];
  private readonly hasKey: (providerId: string) => boolean;
  private readonly rateBudget: RateBudgetTracker;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly now: () => number;
  private readonly baseBackoffMs: number;
  private readonly cooldowns = new Map<string, { untilMs: number; attempts: number }>();

  constructor(entries: ProviderEntry[], deps: ProviderRouterDeps) {
    this.entries = entries;
    this.hasKey = deps.hasKey;
    this.rateBudget = deps.rateBudget ?? new RateBudgetTracker();
    this.circuitBreaker = deps.circuitBreaker ?? new CircuitBreaker();
    this.now = deps.now ?? (() => Date.now());
    this.baseBackoffMs = deps.baseBackoffMs ?? 1000;
  }

  private sortEntries(routingMode: RoutingMode): ProviderEntry[] {
    return [...this.entries].sort((a, b) => {
      if (routingMode === 'cloud_first' && a.config.kind !== b.config.kind) {
        return a.config.kind === 'cloud' ? -1 : 1;
      }
      if (routingMode === 'local_first' && a.config.kind !== b.config.kind) {
        return a.config.kind === 'local' ? -1 : 1;
      }
      return a.config.priority - b.config.priority;
    });
  }

  private applyCooldown(providerId: string, retryAfterMs?: number): number {
    const nowMs = this.now();
    const prev = this.cooldowns.get(providerId);
    const attempts = (prev?.attempts ?? 0) + 1;
    let delayMs: number;
    if (retryAfterMs !== undefined && retryAfterMs > 0) {
      delayMs = retryAfterMs;
    } else {
      const exp = this.baseBackoffMs * Math.pow(2, attempts - 1);
      const jitter = Math.floor(Math.random() * Math.min(500, exp * 0.25));
      delayMs = exp + jitter;
    }
    const untilMs = nowMs + delayMs;
    this.cooldowns.set(providerId, { untilMs, attempts });
    return untilMs;
  }

  async call(req: LlmCallRequest, options: RouterCallOptions): Promise<LlmCallResponse> {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const ordered = this.sortEntries(options.routingMode);
    let earliestAvailableMs: number | null = null;
    let lastError: unknown = null;

    for (const entry of ordered) {
      const { config, provider } = entry;
      if (!config.enabled) {
        continue;
      }
      if (options.excludedProviderIds?.has(config.id)) {
        continue;
      }
      if (options.routingMode === 'cloud_only' && config.kind === 'local') {
        continue;
      }
      if ((options.localOnly || options.routingMode === 'local_only') && config.kind === 'cloud') {
        continue;
      }

      assertRouteAllowed(provider.kind, options.routingMode, options.localOnly);

      if (config.kind === 'cloud' && !this.hasKey(config.id)) {
        continue;
      }

      const nowMs = this.now();

      const openUntil = this.circuitBreaker.getOpenUntil(config.id, nowMs);
      if (openUntil !== null) {
        earliestAvailableMs =
          earliestAvailableMs === null ? openUntil : Math.min(earliestAvailableMs, openUntil);
        continue;
      }

      const cooldown = this.cooldowns.get(config.id);
      if (cooldown && nowMs < cooldown.untilMs) {
        earliestAvailableMs =
          earliestAvailableMs === null
            ? cooldown.untilMs
            : Math.min(earliestAvailableMs, cooldown.untilMs);
        continue;
      }

      const budgetCheck = this.rateBudget.canConsume(
        config.id,
        config.requestsPerMin,
        config.requestsPerDay,
        nowMs,
      );
      if (!budgetCheck.allowed) {
        const retryAt = nowMs + (budgetCheck.retryAfterMs ?? 60_000);
        earliestAvailableMs =
          earliestAvailableMs === null ? retryAt : Math.min(earliestAvailableMs, retryAt);
        continue;
      }

      this.rateBudget.consume(config.id, config.requestsPerMin, config.requestsPerDay, nowMs);

      try {
        const response = await provider.call(
          { ...req, model: req.model ?? config.model },
          options.signal,
        );
        this.circuitBreaker.recordSuccess(config.id);
        this.cooldowns.delete(config.id);
        return response;
      } catch (err) {
        if (options.signal?.aborted) {
          throw err;
        }
        lastError = err;

        if (err instanceof RateLimitError) {
          const untilMs = this.applyCooldown(config.id, err.retryAfterMs);
          this.circuitBreaker.recordFailure(config.id, this.now());
          earliestAvailableMs =
            earliestAvailableMs === null ? untilMs : Math.min(earliestAvailableMs, untilMs);
          continue;
        }

        if (err instanceof ProviderServerError || err instanceof TimeoutError) {
          const untilMs = this.applyCooldown(config.id);
          this.circuitBreaker.recordFailure(config.id, this.now());
          earliestAvailableMs =
            earliestAvailableMs === null ? untilMs : Math.min(earliestAvailableMs, untilMs);
          continue;
        }

        if (err instanceof AuthError) {
          this.circuitBreaker.recordFailure(config.id, this.now());
          continue;
        }

        throw err;
      }
    }

    if (earliestAvailableMs !== null) {
      const nextAvailableMs = Math.max(0, earliestAvailableMs - this.now());
      throw new AllProvidersCoolingDownError(nextAvailableMs);
    }

    if (lastError instanceof Error) {
      throw lastError;
    }
    if (lastError !== null) {
      throw new Error('Provider call failed');
    }

    throw new Error('No eligible providers available for the requested routing mode');
  }
}
