/**
 * Feature-flag exposure logging (Plan 01 §15.6, Plan 03 G28): `experiment.exposed {flag, variant}`
 * the first time a subject is evaluated for a flag each day. Dedupe lives behind a store
 * interface (Redis in the API, memory in the browser and tests).
 */
import type { AnalyticsContext } from './context.js';
import type { AnalyticsTracker } from './tracker.js';

export interface ExposureDedupeStore {
  /** Returns true the first time `key` is claimed within `ttlSec`. */
  claim(key: string, ttlSec: number): Promise<boolean> | boolean;
}

export class MemoryExposureStore implements ExposureDedupeStore {
  private readonly entries = new Map<string, number>();

  constructor(
    private readonly maxEntries = 10_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  claim(key: string, ttlSec: number): boolean {
    const current = this.now();
    const expiresAt = this.entries.get(key);
    if (expiresAt !== undefined && expiresAt > current) return false;
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, current + ttlSec * 1000);
    return true;
  }
}

export interface ExposureInput {
  flag: string;
  variant: string;
  /** Who was evaluated: the user id, or the anonymous id before sign-up. */
  context: AnalyticsContext;
}

export interface ExposureLoggerOptions {
  tracker: AnalyticsTracker;
  store?: ExposureDedupeStore;
  now?: () => Date;
}

export type ExposureLogger = (input: ExposureInput) => Promise<boolean>;

/** Returns a logger that emits at most one `experiment.exposed` per subject, flag and UTC day. */
export function createExposureLogger(options: ExposureLoggerOptions): ExposureLogger {
  const store = options.store ?? new MemoryExposureStore();
  const now = options.now ?? (() => new Date());
  return async ({ flag, variant, context }) => {
    const subject = context.userId ?? context.anonymousId;
    if (!subject) return false;
    const day = now().toISOString().slice(0, 10);
    const claimed = await store.claim(`exp:${flag}:${subject}:${day}`, 86_400);
    if (!claimed) return false;
    await options.tracker.track({ name: 'experiment.exposed', properties: { flag, variant } }, context);
    return true;
  };
}
