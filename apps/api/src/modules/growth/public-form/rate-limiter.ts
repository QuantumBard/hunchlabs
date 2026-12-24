/**
 * Throttling for public endpoints (Plan 01 §15.7). The interface is async so a Redis-backed
 * limiter (shared across Cloud Run instances) can replace the in-process one without touching
 * callers; until the API has a Redis client, limits are per instance.
 */
export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowSec: number): Promise<RateLimitResult>;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly now: () => number = () => Date.now(),
    private readonly maxKeys = 50_000,
  ) {}

  async consume(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
    const current = this.now();
    const windowMs = windowSec * 1000;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > current - windowMs);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((recent[0]! + windowMs - current) / 1000)) };
    }
    recent.push(current);
    this.hits.delete(key);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(): void {
    this.hits.clear();
  }
}
