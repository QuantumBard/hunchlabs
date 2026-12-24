import { isOutboxEventType } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { BULLMQ_DEFAULT_PREFIX, OutboxPublisher, publishRetryDelayMs } from '../src/outbox/outbox-publisher.js';
import { OUTBOX_ROUTES, routesFor } from '../src/outbox/routes.js';
import { moneySweeps, RECONCILIATION_CRON } from '../src/jobs/money-sweeps/sweeps.js';
import { WORKER_QUEUES } from '../src/queues.js';

describe('outbox routing', () => {
  it('routes invitations to the invitation e-mail queue on the shared prefix', () => {
    for (const type of ['invitation.created', 'invitation.resent']) {
      const routes = routesFor(type);
      expect(routes.map((r) => r.queue)).toEqual([WORKER_QUEUES.TEAM_INVITATION_EMAIL]);
      expect(routes[0]?.prefix).toBe('shared');
    }
  });

  it('routes money consumers and buyer notifications to the shared prefix', () => {
    expect(routesFor('user.mfa_removed').map((r) => r.queue)).toEqual([WORKER_QUEUES.MONEY_EVENTS]);
    expect(routesFor('seller.payout_account_verified').map((r) => r.queue)).toEqual([WORKER_QUEUES.MONEY_EVENTS]);
    expect(routesFor('batch.cancelled').map((r) => r.queue)).toEqual([WORKER_QUEUES.MONEY_EVENTS]);
    expect(routesFor('preorder.confirmed').map((r) => r.queue)).toEqual([WORKER_QUEUES.NOTIFICATION_DISPATCH]);
    expect(routesFor('preorder.refund_failed').map((r) => r.queue)).toEqual([WORKER_QUEUES.NOTIFICATION_DISPATCH]);
    expect(routesFor('batch.opened')).toEqual([]);
    const publisher = new OutboxPublisher({ db: {} as never, prefix: 'hl' });
    expect(routesFor('user.mfa_removed').map((r) => publisher.prefixOf(r))).toEqual(['hl']);
    expect(routesFor('invitation.created').map((r) => publisher.prefixOf(r))).toEqual(['hl']);
    expect(publisher.prefixOf({ ...routesFor('invitation.created')[0]!, prefix: 'bullmq-default' })).toBe(BULLMQ_DEFAULT_PREFIX);
  });

  it('only routes event types that exist in the contracts', () => {
    for (const route of OUTBOX_ROUTES) {
      for (const type of route.events) expect(isOutboxEventType(type), `${route.queue}: ${type}`).toBe(true);
      expect(route.jobOptions.attempts).toBeGreaterThan(1);
    }
  });

  it('backs failed publications off exponentially, capped at 5 minutes', () => {
    expect([1, 2, 3, 8, 9, 30].map(publishRetryDelayMs)).toEqual([2_000, 4_000, 8_000, 256_000, 300_000, 300_000]);
  });
});

describe('money sweeps', () => {
  it('registers one scheduler per sweep queue with BullMQ-safe ids', () => {
    const sweeps = moneySweeps(60_000);
    expect(new Set(sweeps.map((s) => s.queue)).size).toBe(sweeps.length);
    for (const sweep of sweeps) {
      expect(sweep.schedulerId).not.toContain(':');
      expect(sweep.steps.length).toBeGreaterThan(0);
    }
    expect(sweeps.find((s) => s.queue === WORKER_QUEUES.PAYMENT_RECONCILIATION)?.repeat).toEqual(RECONCILIATION_CRON);
    expect(sweeps.find((s) => s.queue === WORKER_QUEUES.FUNDING_EVALUATION)?.repeat).toEqual({ every: 60_000 });
  });
});
