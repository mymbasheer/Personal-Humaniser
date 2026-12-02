export interface DailyCounterRecord {
  date: string;
  count: number;
}

export interface DailyCounterStore {
  get(providerId: string): DailyCounterRecord | undefined;
  set(providerId: string, record: DailyCounterRecord): void;
}

class InMemoryDailyCounterStore implements DailyCounterStore {
  private readonly data = new Map<string, DailyCounterRecord>();

  get(providerId: string): DailyCounterRecord | undefined {
    return this.data.get(providerId);
  }

  set(providerId: string, record: DailyCounterRecord): void {
    this.data.set(providerId, record);
  }
}

interface TokenBucketState {
  tokens: number;
  lastRefillMs: number;
}

function getLocalDateKey(nowMs: number): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${String(year)}-${month}-${day}`;
}

function getNextLocalMidnightMs(nowMs: number): number {
  const d = new Date(nowMs);
  d.setHours(24, 0, 0, 0);
  return d.getTime() - nowMs;
}

export class RateBudgetTracker {
  private readonly buckets = new Map<string, TokenBucketState>();
  private readonly dailyStore: DailyCounterStore;

  constructor(dailyStore?: DailyCounterStore) {
    this.dailyStore = dailyStore ?? createDefaultDailyStore();
  }

  private getBucket(providerId: string, requestsPerMin: number, nowMs: number): TokenBucketState {
    let bucket = this.buckets.get(providerId);
    if (!bucket) {
      bucket = { tokens: requestsPerMin, lastRefillMs: nowMs };
      this.buckets.set(providerId, bucket);
      return bucket;
    }

    const elapsedMs = Math.max(0, nowMs - bucket.lastRefillMs);
    if (elapsedMs > 0) {
      const refill = (elapsedMs / 60_000) * requestsPerMin;
      bucket.tokens = Math.min(requestsPerMin, bucket.tokens + refill);
      bucket.lastRefillMs = nowMs;
    }
    return bucket;
  }

  private getDailyRecord(providerId: string, nowMs: number): DailyCounterRecord {
    const today = getLocalDateKey(nowMs);
    const existing = this.dailyStore.get(providerId);
    if (!existing || existing.date !== today) {
      const fresh: DailyCounterRecord = { date: today, count: 0 };
      this.dailyStore.set(providerId, fresh);
      return fresh;
    }
    return existing;
  }

  canConsume(
    providerId: string,
    requestsPerMin: number,
    requestsPerDay: number,
    nowMs = Date.now(),
  ): { allowed: boolean; retryAfterMs?: number } {
    if (requestsPerDay > 0) {
      const daily = this.getDailyRecord(providerId, nowMs);
      if (daily.count >= requestsPerDay) {
        return { allowed: false, retryAfterMs: getNextLocalMidnightMs(nowMs) };
      }
    }

    if (requestsPerMin > 0) {
      const bucket = this.getBucket(providerId, requestsPerMin, nowMs);
      if (bucket.tokens < 1) {
        const missing = 1 - bucket.tokens;
        const retryAfterMs = Math.ceil((missing / requestsPerMin) * 60_000);
        return { allowed: false, retryAfterMs };
      }
    }

    return { allowed: true };
  }

  consume(
    providerId: string,
    requestsPerMin: number,
    requestsPerDay: number,
    nowMs = Date.now(),
  ): boolean {
    const check = this.canConsume(providerId, requestsPerMin, requestsPerDay, nowMs);
    if (!check.allowed) {
      return false;
    }

    if (requestsPerMin > 0) {
      const bucket = this.getBucket(providerId, requestsPerMin, nowMs);
      bucket.tokens = Math.max(0, bucket.tokens - 1);
    }

    if (requestsPerDay > 0) {
      const daily = this.getDailyRecord(providerId, nowMs);
      this.dailyStore.set(providerId, {
        date: daily.date,
        count: daily.count + 1,
      });
    }

    return true;
  }
}

function createDefaultDailyStore(): DailyCounterStore {
  if (process.env.VITEST) {
    return new InMemoryDailyCounterStore();
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Store = require('electron-store') as typeof import('electron-store');
    const store = new Store<Record<string, DailyCounterRecord>>({
      name: 'provider-daily-budgets',
    });
    return {
      get: (providerId) => store.get(providerId),
      set: (providerId, record) => {
        store.set(providerId, record);
      },
    };
  } catch {
    return new InMemoryDailyCounterStore();
  }
}
