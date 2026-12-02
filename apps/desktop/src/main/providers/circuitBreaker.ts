interface CircuitState {
  consecutiveFailures: number;
  openUntilMs: number | null;
}

export class CircuitBreaker {
  private readonly states = new Map<string, CircuitState>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(options?: { failureThreshold?: number; cooldownMs?: number }) {
    this.failureThreshold = options?.failureThreshold ?? 3;
    this.cooldownMs = options?.cooldownMs ?? 5 * 60 * 1000;
  }

  isOpen(providerId: string, nowMs = Date.now()): boolean {
    const state = this.states.get(providerId);
    if (!state || state.openUntilMs === null) {
      return false;
    }
    if (nowMs >= state.openUntilMs) {
      state.openUntilMs = null;
      state.consecutiveFailures = 0;
      return false;
    }
    return true;
  }

  getOpenUntil(providerId: string, nowMs = Date.now()): number | null {
    if (!this.isOpen(providerId, nowMs)) {
      return null;
    }
    return this.states.get(providerId)?.openUntilMs ?? null;
  }

  recordSuccess(providerId: string): void {
    this.states.set(providerId, {
      consecutiveFailures: 0,
      openUntilMs: null,
    });
  }

  recordFailure(providerId: string, nowMs = Date.now()): void {
    const state = this.states.get(providerId) ?? {
      consecutiveFailures: 0,
      openUntilMs: null,
    };
    state.consecutiveFailures += 1;
    if (state.consecutiveFailures >= this.failureThreshold) {
      state.openUntilMs = nowMs + this.cooldownMs;
    }
    this.states.set(providerId, state);
  }
}
