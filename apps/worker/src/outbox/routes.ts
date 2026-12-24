import { BUYER_NOTIFIED_EVENTS, MONEY_OUTBOX_EVENTS } from '@hunchlabs/money';
import type { JobsOptions } from 'bullmq';

import { TEAM_INVITATION_EMAIL_EVENTS } from '../jobs/team-invitation-email/processor.js';
import { WORKER_QUEUES } from '../queues.js';

/**
 * Which Redis key prefix a queue's consumer listens on:
 * - `shared`: `REDIS_KEY_PREFIX` (every worker in main.ts; tests use `hl-money-test`).
 * - `bullmq-default`: for a consumer whose `Worker` passes no `prefix` (BullMQ's `bull`).
 */
export type QueuePrefixKind = 'shared' | 'bullmq-default';

export interface OutboxRoute {
  queue: string;
  events: readonly string[];
  prefix: QueuePrefixKind;
  jobOptions: JobsOptions;
}

/** Job retries with exponential backoff; finished jobs are kept long enough for jobId dedupe. */
const RETRYING: JobsOptions = {
  attempts: 8,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 7 * 86_400, count: 10_000 },
  removeOnFail: { age: 30 * 86_400 },
};

/**
 * Outbox routing (Plan 02 §14.1). An event may feed several queues; each job's id is the outbox
 * row id, so a re-publication of the same row is a no-op in BullMQ. Events without a route are
 * marked published (nobody consumes them yet).
 */
export const OUTBOX_ROUTES: readonly OutboxRoute[] = [
  { queue: WORKER_QUEUES.TEAM_INVITATION_EMAIL, events: TEAM_INVITATION_EMAIL_EVENTS, prefix: 'shared', jobOptions: RETRYING },
  // Money consumers must not be dropped (the MFA payout hold, refund fan-out): more attempts.
  { queue: WORKER_QUEUES.MONEY_EVENTS, events: MONEY_OUTBOX_EVENTS, prefix: 'shared', jobOptions: { ...RETRYING, attempts: 12 } },
  { queue: WORKER_QUEUES.NOTIFICATION_DISPATCH, events: BUYER_NOTIFIED_EVENTS, prefix: 'shared', jobOptions: RETRYING },
];

export function routesFor(eventType: string, routes: readonly OutboxRoute[] = OUTBOX_ROUTES): OutboxRoute[] {
  return routes.filter((route) => route.events.includes(eventType));
}
