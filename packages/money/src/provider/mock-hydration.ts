import type { $Enums } from '@hunchlabs/database';

import type { MoneyContext } from '../context.js';
import { type MockAdoptInput, MockPaymentProvider } from './mock.js';
import type { ProviderPayment, ProviderPaymentStatus, ProviderRefundStatus, ProviderTransfer, ProviderTransferStatus, Tranche } from './port.js';

type AdoptedRefund = NonNullable<MockAdoptInput['refunds']>[number];

const TRANCHE_BY_KIND: Record<$Enums.TransferKind, Tranche> = { ADVANCE: 'A', MAIN: 'B', HOLDBACK: 'C' };

const maxMinor = (a: bigint, b: bigint): bigint => (a > b ? a : b);

/** What the mock reports for a payment: partly refunded or disputed stays `captured`; fully refunded is `refunded`. */
export function mockPaymentStatus(status: $Enums.PaymentStatus, amountMinor: bigint, refundedMinor: bigint): ProviderPaymentStatus {
  switch (status) {
    case 'CREATED':
      return 'created';
    case 'AUTHORIZED':
      return 'authorized';
    case 'FAILED':
      return 'failed';
    default:
      return refundedMinor >= amountMinor ? 'refunded' : 'captured';
  }
}

/** What the mock reports for a transfer: a fee sweep leaves it `partially_reversed`, released or not. */
export function mockTransferStatus(row: { status: $Enums.TransferStatus; amountMinor: bigint; reversedMinor: bigint }): ProviderTransferStatus {
  switch (row.status) {
    case 'CREATED':
      return 'created';
    case 'FAILED':
      return 'failed';
    case 'SETTLED':
      return 'settled';
    case 'REVERSED':
      return 'reversed';
    default:
      if (row.reversedMinor <= 0n) return 'processed';
      return row.reversedMinor >= row.amountMinor ? 'reversed' : 'partially_reversed';
  }
}

/** What the mock reports for a refund it accepted: pending until processed; anything finished by hand had failed there. */
export function mockRefundStatus(status: $Enums.RefundStatus): ProviderRefundStatus {
  switch (status) {
    case 'PROCESSED':
      return 'processed';
    case 'PENDING':
    case 'PROCESSING':
      return 'pending';
    default:
      return 'failed';
  }
}

/**
 * Local dev only: rebuilds a fresh mock's memory from our own records (payments, provider
 * transfers, refunds). The mock lives in process memory, so without this a restarted API or worker
 * (`nest --watch`, `tsx watch`) can never release, reverse or refund what was captured before it
 * started. A no-op for every other provider and in hosted environments. Never throws: on failure it
 * logs, and the mock keeps learning from webhook hints as before.
 */
export async function hydrateMockProvider(ctx: MoneyContext): Promise<{ payments: number; transfers: number; refunds: number } | null> {
  const mock = ctx.provider;
  if (!(mock instanceof MockPaymentProvider) || ctx.config.provider.hosted) return null;
  try {
    const ofMock = { provider: mock.name, providerPaymentId: { not: null } };
    const [paymentRows, transferRows, refundRows] = await Promise.all([
      ctx.db.payment.findMany({
        where: ofMock,
        select: {
          providerPaymentId: true,
          providerOrderId: true,
          amountMinor: true,
          refundedMinor: true,
          currency: true,
          status: true,
          method: true,
          capturedAt: true,
          failureCode: true,
          providerFeeMinor: true,
          providerTaxMinor: true,
        },
      }),
      ctx.db.providerTransfer.findMany({
        where: { payment: ofMock },
        select: {
          providerTransferId: true,
          kind: true,
          amountMinor: true,
          reversedMinor: true,
          onHold: true,
          status: true,
          settlementId: true,
          payment: { select: { providerPaymentId: true } },
          linkedAccount: { select: { providerAccountId: true } },
        },
      }),
      ctx.db.refund.findMany({
        where: { providerRefundId: { not: null }, payment: ofMock },
        select: {
          id: true,
          providerRefundId: true,
          amountMinor: true,
          status: true,
          arn: true,
          lastError: true,
          idempotencyKey: true,
          payment: { select: { providerPaymentId: true } },
        },
      }),
    ]);
    const refunds: AdoptedRefund[] = refundRows.flatMap((r) => {
      if (!r.providerRefundId || !r.payment.providerPaymentId) return [];
      const status = mockRefundStatus(r.status);
      return [
        {
          providerRefundId: r.providerRefundId,
          providerPaymentId: r.payment.providerPaymentId,
          amountMinor: r.amountMinor,
          status,
          arn: r.arn,
          refundRef: r.id,
          failureReason: status === 'failed' ? (r.lastError ?? 'FAILED') : null,
          idempotencyKey: r.idempotencyKey,
        },
      ];
    });
    // As in createRefund, a refund the provider accepted counts against the payment at once.
    const accepted = new Map<string, bigint>();
    for (const r of refunds) if (r.status !== 'failed') accepted.set(r.providerPaymentId, (accepted.get(r.providerPaymentId) ?? 0n) + r.amountMinor);
    const payments: ProviderPayment[] = paymentRows.flatMap((p) => {
      if (!p.providerPaymentId) return [];
      const refundedMinor = maxMinor(p.refundedMinor, accepted.get(p.providerPaymentId) ?? 0n);
      return [
        {
          providerPaymentId: p.providerPaymentId,
          providerOrderId: p.providerOrderId,
          amountMinor: p.amountMinor,
          amountRefundedMinor: refundedMinor,
          currency: p.currency,
          status: mockPaymentStatus(p.status, p.amountMinor, refundedMinor),
          method: p.method,
          instrumentRef: null,
          capturedAt: p.capturedAt,
          failureCode: p.failureCode,
          feeMinor: p.providerFeeMinor,
          taxMinor: p.providerTaxMinor,
        },
      ];
    });
    const transfers: ProviderTransfer[] = transferRows.flatMap((t) =>
      t.payment.providerPaymentId
        ? [
            {
              providerTransferId: t.providerTransferId,
              providerPaymentId: t.payment.providerPaymentId,
              linkedAccountRef: t.linkedAccount.providerAccountId,
              amountMinor: t.amountMinor,
              amountReversedMinor: t.reversedMinor,
              onHold: t.onHold,
              status: mockTransferStatus(t),
              tranche: TRANCHE_BY_KIND[t.kind],
              settlementId: t.settlementId,
            },
          ]
        : [],
    );
    const adopted = mock.adopt({ payments, transfers, refunds });
    ctx.logger.info('mock payment provider hydrated from our records', adopted);
    return adopted;
  } catch (error) {
    ctx.logger.warn('mock payment provider hydration failed; it learns from webhooks only', { error: (error as Error).message });
    return null;
  }
}
