import { handleDisputeCreated, handleDisputeResolved } from '../chargebacks/service.js';
import type { MoneyContext } from '../context.js';
import { sha256Hex } from '../crypto.js';
import { isMoneyError } from '../errors.js';
import type { ParsedPaymentEvent } from '../provider/port.js';
import { ProviderError } from '../provider/port.js';
import { markRefundFailed, markRefundProcessed } from '../refunds/service.js';
import { applyCapture, applyPaymentFailure, NotReadyError } from './capture.js';

export const PAYMENT_EVENT_MAX_ATTEMPTS = 12;

export type EventOutcome = 'PROCESSED' | 'IGNORED' | 'FAILED' | 'SKIPPED';

/** Delay before re-trying a FAILED event: 10 s, 20 s, 40 s … capped at 10 minutes. */
export function paymentEventRetryDelayMs(attempts: number): number {
  return Math.min(10_000 * 2 ** Math.max(0, attempts - 1), 600_000);
}

/**
 * Processes one stored webhook event (worker). Handlers are idempotent and tolerate any order
 * (captured before authorized, refund webhook before our executor stored the refund id…); a
 * handler that is "not ready yet" marks the event FAILED and the sweep retries it with backoff.
 */
export async function processPaymentEvent(ctx: MoneyContext, paymentEventId: string): Promise<EventOutcome> {
  const event = await ctx.db.paymentEvent.findUnique({ where: { id: paymentEventId } });
  if (!event || (event.status !== 'RECEIVED' && event.status !== 'FAILED')) return 'SKIPPED';
  if (event.provider !== ctx.provider.name) return 'SKIPPED';
  if (event.attempts >= PAYMENT_EVENT_MAX_ATTEMPTS) return 'SKIPPED';
  const claimed = await ctx.db.paymentEvent.updateMany({
    where: { id: event.id, status: event.status, attempts: event.attempts },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return 'SKIPPED';
  const requestId = `payment-event:${event.id}`;
  try {
    if (!event.payloadEncrypted) throw new Error('Stored event has no payload');
    const raw = ctx.cipher.decrypt(event.payloadEncrypted);
    if (sha256Hex(raw) !== event.payloadHash) throw new Error('Stored payload does not match its hash');
    const parsed = ctx.provider.parseWebhook(raw);
    const subject = await dispatchEvent(ctx, parsed, requestId);
    await ctx.db.paymentEvent.update({
      where: { id: event.id },
      data: {
        status: subject === 'IGNORED' ? 'IGNORED' : 'PROCESSED',
        processedAt: ctx.now(),
        lastError: null,
        ...(subject !== 'IGNORED' && subject ? { subjectType: subject.type, subjectId: subject.id } : {}),
      },
    });
    return subject === 'IGNORED' ? 'IGNORED' : 'PROCESSED';
  } catch (error) {
    const message =
      error instanceof ProviderError ? `${error.code}: ${error.message}` : isMoneyError(error) ? `${error.code}: ${error.message}` : (error as Error).message;
    if (!(error instanceof NotReadyError)) ctx.logger.error('payment event failed', { paymentEventId: event.id, error: message });
    await ctx.db.paymentEvent.update({
      where: { id: event.id },
      data: { status: 'FAILED', lastError: message.slice(0, 1000), processedAt: ctx.now() },
    });
    return 'FAILED';
  }
}

type Subject = { type: string; id: string } | null | 'IGNORED';

async function dispatchEvent(ctx: MoneyContext, event: ParsedPaymentEvent, requestId: string): Promise<Subject> {
  switch (event.type) {
    case 'payment.authorized':
    case 'payment.captured': {
      if (!event.providerPaymentId) return 'IGNORED';
      let payment = await ctx.provider.fetchPayment(event.providerPaymentId, event);
      if (payment.status === 'authorized') {
        payment = await ctx.provider.capturePayment(payment.providerPaymentId, payment.amountMinor, payment.currency);
      }
      if (payment.status === 'failed' || payment.status === 'created') return 'IGNORED';
      const transfers = await ctx.provider.listPaymentTransfers(payment.providerPaymentId, event);
      await applyCapture(ctx, { providerPayment: payment, transfers, requestId });
      const row = await ctx.db.payment.findFirst({ where: { provider: ctx.provider.name, providerPaymentId: payment.providerPaymentId }, select: { id: true } });
      return row ? { type: 'Payment', id: row.id } : null;
    }
    case 'payment.failed': {
      if (!event.providerOrderId) return 'IGNORED';
      await applyPaymentFailure(ctx, { providerOrderId: event.providerOrderId, failureCode: event.failureCode, method: event.hint.payment?.method ?? null, requestId });
      return null;
    }
    case 'refund.processed':
    case 'refund.failed': {
      const refund = await ctx.db.refund.findFirst({
        where: {
          OR: [
            ...(event.providerRefundId ? [{ providerRefundId: event.providerRefundId }] : []),
            ...(event.refundRef && /^[0-9a-f-]{36}$/i.test(event.refundRef) ? [{ id: event.refundRef }] : []),
          ],
        },
        select: { id: true, status: true },
      });
      if (!refund) throw new NotReadyError('Refund for this webhook is not known yet.');
      if (event.type === 'refund.processed') {
        await markRefundProcessed(ctx, refund.id, { providerRefundId: event.providerRefundId ?? '', arn: event.arn }, requestId);
      } else if (refund.status === 'PROCESSING') {
        await markRefundFailed(ctx, refund.id, event.failureCode ?? 'REFUND_FAILED', requestId);
      }
      return { type: 'Refund', id: refund.id };
    }
    case 'transfer.processed':
    case 'transfer.settled':
    case 'transfer.failed': {
      if (!event.providerTransferId) return 'IGNORED';
      const transfer = await ctx.db.providerTransfer.findUnique({ where: { providerTransferId: event.providerTransferId } });
      if (!transfer) throw new NotReadyError('Transfer for this webhook is not known yet.');
      if (event.type === 'transfer.settled') {
        const settlementId = event.hint.transfers?.[0]?.settlementId ?? null;
        await ctx.db.providerTransfer.update({
          where: { id: transfer.id },
          data: { status: transfer.status === 'RELEASED' || transfer.status === 'SETTLED' ? 'SETTLED' : transfer.status, ...(settlementId ? { settlementId } : {}) },
        });
      } else if (event.type === 'transfer.failed') {
        await ctx.db.providerTransfer.update({ where: { id: transfer.id }, data: { status: 'FAILED' } });
        ctx.logger.error('provider transfer failed', { transferId: transfer.id });
      }
      return { type: 'ProviderTransfer', id: transfer.id };
    }
    case 'dispute.created': {
      const id = await handleDisputeCreated(ctx, event, requestId);
      return id ? { type: 'Chargeback', id } : 'IGNORED';
    }
    case 'dispute.won':
    case 'dispute.lost': {
      const id = await handleDisputeResolved(ctx, event, event.type === 'dispute.won' ? 'WON' : 'LOST', requestId);
      return id ? { type: 'Chargeback', id } : 'IGNORED';
    }
    case 'account.status_changed': {
      if (!event.providerAccountId || !event.accountStatus) return 'IGNORED';
      const account = await ctx.db.providerLinkedAccount.findFirst({ where: { provider: ctx.provider.name, providerAccountId: event.providerAccountId } });
      if (!account) return 'IGNORED';
      await ctx.db.providerLinkedAccount.update({
        where: { id: account.id },
        data: {
          status: event.accountStatus,
          lastSyncedAt: ctx.now(),
          ...(event.accountStatus === 'ACTIVATED' && !account.activatedAt ? { activatedAt: ctx.now() } : {}),
        },
      });
      return null;
    }
    case 'settlement.processed':
    case 'ignored':
    default:
      return 'IGNORED';
  }
}

/** Worker sweep: RECEIVED events in arrival order, then FAILED events whose backoff has elapsed. */
export async function sweepPaymentEvents(ctx: MoneyContext, options: { limit?: number } = {}): Promise<Record<EventOutcome, number>> {
  const now = ctx.now();
  const limit = options.limit ?? 100;
  const received = await ctx.db.paymentEvent.findMany({
    where: { provider: ctx.provider.name, status: 'RECEIVED' },
    orderBy: { receivedAt: 'asc' },
    take: limit,
    select: { id: true },
  });
  const failed = await ctx.db.paymentEvent.findMany({
    where: { provider: ctx.provider.name, status: 'FAILED', attempts: { lt: PAYMENT_EVENT_MAX_ATTEMPTS } },
    orderBy: { receivedAt: 'asc' },
    take: limit,
    select: { id: true, attempts: true, processedAt: true },
  });
  const due = failed.filter((e) => !e.processedAt || e.processedAt.getTime() + paymentEventRetryDelayMs(e.attempts) <= now.getTime());
  const counts: Record<EventOutcome, number> = { PROCESSED: 0, IGNORED: 0, FAILED: 0, SKIPPED: 0 };
  for (const row of [...received, ...due]) counts[await processPaymentEvent(ctx, row.id)] += 1;
  return counts;
}
