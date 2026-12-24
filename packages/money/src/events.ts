import { cancelBatchWithRefunds, refundFailedBatch } from './close/service.js';
import type { MoneyContext } from './context.js';
import { systemActor } from './audit.js';
import { applyMfaResetHold } from './maintenance/mfa-hold.js';
import { syncLinkedAccount } from './maintenance/linked-accounts.js';

/** Outbox events the money engine consumes (routed to the worker's `money-events` queue). */
export const MONEY_OUTBOX_EVENTS = ['user.mfa_removed', 'seller.payout_account_verified', 'batch.cancelled', 'batch.failed'] as const;
export type MoneyOutboxEventType = (typeof MONEY_OUTBOX_EVENTS)[number];

export const isMoneyOutboxEvent = (eventType: string): eventType is MoneyOutboxEventType =>
  (MONEY_OUTBOX_EVENTS as readonly string[]).includes(eventType);

export interface MoneyOutboxEvent {
  id: string;
  eventType: string;
  payload: unknown;
  occurredAt: Date;
}

const field = (payload: unknown, key: string): string | null => {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : null;
};

/**
 * Applies one outbox event. Every handler is idempotent on the event id (or on the state it
 * reaches), so BullMQ retries and duplicate publications are harmless.
 */
export async function handleMoneyOutboxEvent(ctx: MoneyContext, event: MoneyOutboxEvent): Promise<string> {
  switch (event.eventType) {
    case 'user.mfa_removed': {
      const userId = field(event.payload, 'userId');
      if (!userId) return 'IGNORED';
      const result = await applyMfaResetHold(ctx, { eventId: event.id, userId, resetAt: event.occurredAt });
      return result ? `HELD:${result.organisations.length}` : 'DUPLICATE';
    }
    case 'seller.payout_account_verified': {
      const organisationId = field(event.payload, 'organisationId');
      if (!organisationId) return 'IGNORED';
      return syncLinkedAccount(ctx, { organisationId, eventId: event.id });
    }
    case 'batch.cancelled': {
      const batchId = field(event.payload, 'batchId');
      if (!batchId) return 'IGNORED';
      const batch = await ctx.db.batch.findUnique({ where: { id: batchId }, select: { status: true } });
      if (!batch || (batch.status !== 'CANCELLED' && batch.status !== 'REFUNDING')) return 'IGNORED';
      const result = await cancelBatchWithRefunds(ctx, systemActor(`outbox:${event.id}`), batchId, { reason: 'Batch cancelled', initiatedBy: 'SYSTEM' });
      return `REFUNDS:${result.refundsCreated}`;
    }
    case 'batch.failed': {
      const batchId = field(event.payload, 'batchId');
      if (!batchId) return 'IGNORED';
      const result = await refundFailedBatch(ctx, systemActor(`outbox:${event.id}`), batchId);
      return `REFUNDS:${result.refundsCreated}`;
    }
    default:
      return 'IGNORED';
  }
}
