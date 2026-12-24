/**
 * Small in-process sliding-window limiter for public identity endpoints (invitation preview,
 * Plan 01 §15.7: 20 / 10 min per IP). Per instance only; a Redis-backed limiter can replace it
 * behind the same `consume()` call when the API gets a Redis client.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Records a hit; returns `{ allowed: false, retryAfterSec }` once the window is full. */
  consume(key: string, nowMs: number = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const windowStart = nowMs - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > windowStart);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((recent[0]! + this.windowMs - nowMs) / 1000)) };
    }
    recent.push(nowMs);
    this.hits.delete(key);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}
