import { handleMoneyOutboxEvent, isMoneyOutboxEvent, type MoneyContext } from '@hunchlabs/money';
import type { Job } from 'bullmq';

import type { OutboxJobData } from '../../queues.js';

/**
 * `money-events`: re-reads the outbox row (the job carries ids only) and applies it. Every
 * handler is idempotent on the event id, so BullMQ retries and re-publications are harmless:
 * `user.mfa_removed` → payout cooling-off hold, `seller.payout_account_verified` → provider
 * linked-account onboarding, `batch.cancelled` → refund fan-out.
 */
export function createMoneyEventsProcessor(ctx: MoneyContext) {
  return async function processMoneyEvent(job: Pick<Job<OutboxJobData>, 'data'>): Promise<string> {
    const event = await ctx.db.outboxEvent.findUnique({
      where: { id: job.data.eventId },
      select: { id: true, eventType: true, payload: true, occurredAt: true },
    });
    if (!event) return 'MISSING';
    if (!isMoneyOutboxEvent(event.eventType)) return 'IGNORED';
    const outcome = await handleMoneyOutboxEvent(ctx, event);
    ctx.logger.info('money event applied', { eventId: event.id, eventType: event.eventType, outcome });
    return outcome;
  };
}
