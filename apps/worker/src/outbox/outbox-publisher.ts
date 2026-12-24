import type { PrismaClient } from '@hunchlabs/database';
import { type ConnectionOptions, type JobsOptions, Queue } from 'bullmq';

import type { OutboxJobData } from '../queues.js';
import { OUTBOX_ROUTES, type OutboxRoute, routesFor } from './routes.js';

/** BullMQ's own default key prefix (what a `Worker` without `prefix` listens on). */
export const BULLMQ_DEFAULT_PREFIX = 'bull';

export interface OutboxQueue {
  add(name: string, data: OutboxJobData, opts: JobsOptions): Promise<unknown>;
  close(): Promise<void>;
}

export interface PublisherLogger {
  info(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface OutboxPublisherOptions {
  db: Pick<PrismaClient, '$transaction'>;
  /** Used by the default queue factory. */
  connection?: ConnectionOptions;
  /** `REDIS_KEY_PREFIX`: queues whose route is `shared`. */
  prefix: string;
  /** Queues whose consumer listens on BullMQ's default prefix (override in tests). */
  defaultPrefix?: string;
  routes?: readonly OutboxRoute[];
  batchSize?: number;
  /** After this many failed publications a row is left for operators (`last_error`). */
  maxAttempts?: number;
  /** Per-call enqueue timeout, so a Redis outage cannot pin the row locks. */
  enqueueTimeoutMs?: number;
  queueFactory?: (name: string, prefix: string) => OutboxQueue;
  now?: () => number;
  logger?: PublisherLogger;
}

export interface PublishResult {
  claimed: number;
  /** Outbox ids marked published in this pass (routed or not). */
  published: string[];
  unrouted: number;
  failed: number;
}

/** 2 s, 4 s, 8 s … capped at 5 min between attempts at the same row. */
export const publishRetryDelayMs = (attempts: number): number => Math.min(2 ** Math.max(attempts, 1) * 1_000, 300_000);

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Transactional outbox publisher (Plan 02 §14.1). Each pass claims unpublished rows with
 * `FOR UPDATE SKIP LOCKED` (several worker replicas never take the same row), enqueues one job
 * per route with `jobId = outbox id` (a re-publication after a crash is a BullMQ no-op), then
 * sets `published_at` in the same transaction. A failed enqueue increments `attempt_count`,
 * stores `last_error` and backs the row off; the pass stops at the first failure so an outage
 * is not hammered. Delivery is at-least-once: consumers are idempotent on the event id.
 */
export class OutboxPublisher {
  private readonly queues = new Map<string, OutboxQueue>();
  private readonly retryAt = new Map<string, number>();
  private readonly routes: readonly OutboxRoute[];
  private readonly batchSize: number;
  private readonly maxAttempts: number;
  private readonly now: () => number;

  constructor(private readonly options: OutboxPublisherOptions) {
    this.routes = options.routes ?? OUTBOX_ROUTES;
    this.batchSize = options.batchSize ?? 100;
    this.maxAttempts = options.maxAttempts ?? 25;
    this.now = options.now ?? Date.now;
  }

  get batchLimit(): number {
    return this.batchSize;
  }

  prefixOf(route: OutboxRoute): string {
    return route.prefix === 'shared' ? this.options.prefix : (this.options.defaultPrefix ?? BULLMQ_DEFAULT_PREFIX);
  }

  private queueFor(route: OutboxRoute): OutboxQueue {
    const prefix = this.prefixOf(route);
    const key = `${prefix}\u0000${route.queue}`;
    let queue = this.queues.get(key);
    if (!queue) {
      if (this.options.queueFactory) {
        queue = this.options.queueFactory(route.queue, prefix);
      } else {
        if (!this.options.connection) throw new Error('OutboxPublisher needs a Redis connection');
        queue = new Queue<OutboxJobData>(route.queue, { connection: this.options.connection, prefix }) as unknown as OutboxQueue;
      }
      this.queues.set(key, queue);
    }
    return queue;
  }

  async publishOnce(): Promise<PublishResult> {
    const now = this.now();
    for (const [id, at] of this.retryAt) if (at <= now) this.retryAt.delete(id);
    const deferred = [...this.retryAt.keys()];
    const result: PublishResult = { claimed: 0, published: [], unrouted: 0, failed: 0 };

    await this.options.db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string; event_type: string; attempt_count: number }>>`
          SELECT id::text AS id, event_type, attempt_count
          FROM outbox_events
          WHERE published_at IS NULL
            AND attempt_count < ${this.maxAttempts}
            AND NOT (id = ANY(${deferred}::uuid[]))
          ORDER BY occurred_at ASC, id ASC
          LIMIT ${this.batchSize}
          FOR UPDATE SKIP LOCKED`;
        result.claimed = rows.length;
        for (const row of rows) {
          const routes = routesFor(row.event_type, this.routes);
          try {
            for (const route of routes) {
              await withTimeout(
                this.queueFor(route).add(row.event_type, { eventId: row.id, eventType: row.event_type }, { ...route.jobOptions, jobId: row.id }),
                this.options.enqueueTimeoutMs ?? 10_000,
                `enqueue ${route.queue}`,
              );
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const attempts = row.attempt_count + 1;
            await tx.outboxEvent.update({ where: { id: row.id }, data: { attemptCount: attempts, lastError: message.slice(0, 2_000) } });
            this.retryAt.set(row.id, this.now() + publishRetryDelayMs(attempts));
            result.failed += 1;
            this.options.logger?.error('outbox publish failed', { eventId: row.id, eventType: row.event_type, attempts, error: message });
            break;
          }
          await tx.outboxEvent.update({ where: { id: row.id }, data: { publishedAt: new Date(), lastError: null } });
          this.retryAt.delete(row.id);
          result.published.push(row.id);
          if (routes.length === 0) result.unrouted += 1;
        }
      },
      { maxWait: 5_000, timeout: 120_000 },
    );
    return result;
  }

  async close(): Promise<void> {
    const queues = [...this.queues.values()];
    this.queues.clear();
    await Promise.allSettled(queues.map((queue) => queue.close()));
  }
}

export interface OutboxPublisherLoop {
  stop(): Promise<void>;
}

/**
 * Polls every `intervalMs`; drains immediately while passes come back full and backs off
 * exponentially (up to 30 s) after failures. One pass at a time per process.
 */
export function startOutboxPublisher(publisher: OutboxPublisher, options: { intervalMs: number; logger?: PublisherLogger }): OutboxPublisherLoop {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();
  let delay = options.intervalMs;

  const tick = async (): Promise<void> => {
    if (stopped) return;
    try {
      const result = await publisher.publishOnce();
      if (result.failed > 0) delay = Math.min(Math.max(delay * 2, options.intervalMs), 30_000);
      else delay = result.claimed >= publisher.batchLimit ? 0 : options.intervalMs;
    } catch (error) {
      delay = Math.min(Math.max(delay * 2, options.intervalMs), 30_000);
      options.logger?.error('outbox publisher pass failed', { error: error instanceof Error ? error.message : String(error) });
    }
    if (!stopped) {
      timer = setTimeout(() => {
        running = tick();
      }, delay);
    }
  };

  running = tick();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
      await publisher.close();
    },
  };
}
