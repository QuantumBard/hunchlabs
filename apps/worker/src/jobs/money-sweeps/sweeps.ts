import {
  applyAmendmentDefaults,
  enforceHoldingBounds,
  flagMissedDispatchDeadlines,
  enforceSpendProofDeadlines,
  type MoneyContext,
  previousIstDate,
  runDailyReconciliation,
  sweepBatchCloses,
  sweepCancelledBatches,
  sweepDeemedDeliveries,
  sweepDeliveryCompletion,
  sweepExpiredReservations,
  sweepGrievanceSlas,
  sweepPaymentEvents,
  sweepPayoutReleases,
  sweepRefunds,
} from '@hunchlabs/money';

import { WORKER_QUEUES } from '../../queues.js';

export type SweepRepeat = { every: number } | { pattern: string; tz: string };

export interface MoneySweep {
  queue: string;
  /** BullMQ job-scheduler id (no `:`). */
  schedulerId: string;
  repeat: SweepRepeat;
  steps: ReadonlyArray<readonly [name: string, run: (ctx: MoneyContext) => Promise<unknown>]>;
}

/** Reconciliation runs nightly for the previous IST day, after provider settlement files land. */
export const RECONCILIATION_CRON = { pattern: '30 2 * * *', tz: 'Asia/Kolkata' } as const;
export const PAYMENT_EVENTS_TICK_MS = 5_000;

/**
 * Periodic money work (Plan 02 §14). Every step is idempotent and safe to overlap with the API,
 * so a missed or doubled tick only delays or repeats a no-op.
 */
export function moneySweeps(sweepIntervalMs: number): MoneySweep[] {
  const every = { every: sweepIntervalMs };
  return [
    {
      queue: WORKER_QUEUES.PAYMENT_EVENTS,
      schedulerId: 'payment-events-tick',
      repeat: { every: PAYMENT_EVENTS_TICK_MS },
      steps: [['paymentEvents', (ctx) => sweepPaymentEvents(ctx)]],
    },
    {
      queue: WORKER_QUEUES.FUNDING_EVALUATION,
      schedulerId: 'funding-evaluation-tick',
      repeat: every,
      steps: [
        ['expiredReservations', (ctx) => sweepExpiredReservations(ctx)],
        ['batchCloses', (ctx) => sweepBatchCloses(ctx)],
      ],
    },
    {
      queue: WORKER_QUEUES.REFUND_EXECUTION,
      schedulerId: 'refund-execution-tick',
      repeat: every,
      steps: [
        ['cancelledBatches', (ctx) => sweepCancelledBatches(ctx)],
        ['refunds', (ctx) => sweepRefunds(ctx)],
      ],
    },
    {
      queue: WORKER_QUEUES.PAYOUT_RELEASE,
      schedulerId: 'payout-release-tick',
      repeat: every,
      steps: [
        ['payoutReleases', (ctx) => sweepPayoutReleases(ctx)],
        ['spendProofDeadlines', (ctx) => enforceSpendProofDeadlines(ctx)],
      ],
    },
    {
      queue: WORKER_QUEUES.PAYMENT_RECONCILIATION,
      schedulerId: 'payment-reconciliation-nightly',
      repeat: RECONCILIATION_CRON,
      steps: [
        [
          'dailyReconciliation',
          async (ctx) => {
            const report = await runDailyReconciliation(ctx, previousIstDate(ctx.now()));
            return { date: report.date, balanced: report.balanced, mismatches: report.mismatches.length };
          },
        ],
      ],
    },
    {
      queue: WORKER_QUEUES.MONEY_MAINTENANCE,
      schedulerId: 'money-maintenance-tick',
      repeat: every,
      steps: [
        ['holdingBounds', (ctx) => enforceHoldingBounds(ctx)],
        ['dispatchDeadlines', (ctx) => flagMissedDispatchDeadlines(ctx)],
        ['deemedDeliveries', (ctx) => sweepDeemedDeliveries(ctx)],
        ['deliveryCompletion', (ctx) => sweepDeliveryCompletion(ctx)],
        ['amendmentDefaults', (ctx) => applyAmendmentDefaults(ctx)],
        ['grievanceSlas', (ctx) => sweepGrievanceSlas(ctx)],
      ],
    },
  ];
}

/** Runs every step even when one fails; throws afterwards so the tick shows as failed. */
export async function runSweep(ctx: MoneyContext, sweep: Pick<MoneySweep, 'queue' | 'steps'>): Promise<Record<string, unknown>> {
  const results: Record<string, unknown> = {};
  const failures: string[] = [];
  for (const [name, run] of sweep.steps) {
    try {
      results[name] = await run(ctx);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${name}: ${message}`);
      ctx.logger.error('money sweep step failed', { queue: sweep.queue, step: name, error: message });
    }
  }
  if (failures.length > 0) throw new Error(`${sweep.queue} failed: ${failures.join('; ')}`);
  return results;
}
