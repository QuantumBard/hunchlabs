import { DomainError } from './errors.js';
import { applyBps, BPS_DENOMINATOR, bpsOf, divideRounded } from './money.js';
import type { BatchStatus, PreorderStatus } from './state-machines.js';
import {
  FUNDING_REVIEW_SIGNAL_CODES,
  type BatchPaymentMode,
  type PreorderRiskStatus,
} from './vocabulary.js';

/**
 * Funding maths for a batch (Plan 02 §5.1, §5.4, §8.2, I-3; Plan 03 D11).
 * Funding is decided on capital, never on units.
 */

/**
 * Pre-order states that count toward committed capital and units (I-3 "counting pre-orders"):
 * paid and not on the refund path. Before close only CONFIRMED exists; LOCKED and later
 * states keep counting so post-FUNDED recomputation and nightly checks stay stable.
 */
export const COUNTING_PREORDER_STATUSES: readonly PreorderStatus[] = [
  'CONFIRMED',
  'LOCKED',
  'SHIPPED',
  'DELIVERY_EXCEPTION',
  'DELIVERED',
  'COMPLETED',
];

/** RESERVE_THEN_PAY reservations: demand without money (`reservedCapital`, not committed). */
export const RESERVATION_PREORDER_STATUSES: readonly PreorderStatus[] = ['RESERVED', 'PAYMENT_REQUESTED'];

/**
 * Pre-order states that hold capacity (I-4 `committedUnits + reservedUnits ≤ maxUnits`):
 * counting pre-orders, reservations and payments still in flight.
 */
export const CAPACITY_HOLDING_PREORDER_STATUSES: readonly PreorderStatus[] = [
  ...COUNTING_PREORDER_STATUSES,
  ...RESERVATION_PREORDER_STATUSES,
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
];

export interface FundingPreorder {
  status: PreorderStatus;
  riskStatus: PreorderRiskStatus;
  /** `Preorder.itemsSubtotalMinor`: goods value, GST-inclusive, delivery fee excluded. */
  itemsSubtotalMinor: bigint;
  /** Base units (Σ quantity × unitsPerItem). */
  units: number;
  buyerId: string;
}

export interface CommittedTotals {
  /** I-3: Σ itemsSubtotalMinor of counting pre-orders with riskStatus CLEAR. */
  committedCapitalMinor: bigint;
  committedUnits: number;
  committedPreorderCount: number;
  /** Distinct buyers among counted pre-orders. */
  committedBuyerCount: number;
  /** Counting pre-orders excluded because riskStatus is HELD (pending review). */
  heldCapitalMinor: bigint;
  heldPreorderCount: number;
  /** RESERVE_THEN_PAY reservations with riskStatus CLEAR. */
  reservedCapitalMinor: bigint;
  reservedUnits: number;
}

/** Recomputes I-3 from rows. VOIDED pre-orders never count; HELD ones are reported separately. */
export function computeCommittedTotals(preorders: readonly FundingPreorder[]): CommittedTotals {
  const totals: CommittedTotals = {
    committedCapitalMinor: 0n,
    committedUnits: 0,
    committedPreorderCount: 0,
    committedBuyerCount: 0,
    heldCapitalMinor: 0n,
    heldPreorderCount: 0,
    reservedCapitalMinor: 0n,
    reservedUnits: 0,
  };
  const buyers = new Set<string>();
  for (const p of preorders) {
    if (p.itemsSubtotalMinor < 0n || !Number.isSafeInteger(p.units) || p.units < 0) {
      throw new DomainError('INVALID_PREORDER_TOTALS', 'Pre-order amounts and units must be non-negative.');
    }
    if (COUNTING_PREORDER_STATUSES.includes(p.status)) {
      if (p.riskStatus === 'CLEAR') {
        totals.committedCapitalMinor += p.itemsSubtotalMinor;
        totals.committedUnits += p.units;
        totals.committedPreorderCount += 1;
        buyers.add(p.buyerId);
      } else if (p.riskStatus === 'HELD') {
        totals.heldCapitalMinor += p.itemsSubtotalMinor;
        totals.heldPreorderCount += 1;
      }
    } else if (RESERVATION_PREORDER_STATUSES.includes(p.status) && p.riskStatus === 'CLEAR') {
      totals.reservedCapitalMinor += p.itemsSubtotalMinor;
      totals.reservedUnits += p.units;
    }
  }
  totals.committedBuyerCount = buyers.size;
  return totals;
}

// ---------------------------------------------------------------------------
// Close evaluation (§5.4)
// ---------------------------------------------------------------------------

export const DEFAULT_PAYMENT_GRACE_MINUTES = 30;
/** RESERVE_THEN_PAY early move to COLLECTING when reserved capital ≥ 1.4 × target (§10.3). */
export const RESERVE_EARLY_COLLECT_BPS = 14_000;

export type BatchFundingDecision =
  /** Window still open (now < closeAt) and no early trigger applies. */
  | { outcome: 'OPEN' }
  /** Closed, but payments started before closeAt may still capture until `until`. */
  | { outcome: 'AWAIT_PAYMENT_GRACE'; until: Date }
  /** Target met but CONCENTRATION/LATE_SURGE is open: stay in CLOSING, admin task due in 24 h. */
  | { outcome: 'NEEDS_REVIEW'; openSignals: string[] }
  | { outcome: 'FUNDED' }
  | { outcome: 'FAILED'; reason: 'BELOW_TARGET' }
  /** RESERVE_THEN_PAY: open the 72-h payment window. */
  | { outcome: 'COLLECTING' };

export interface EvaluateBatchFundingInput {
  batchStatus: BatchStatus;
  paymentMode: BatchPaymentMode;
  targetCapitalMinor: bigint;
  /** From {@link computeCommittedTotals}: after risk exclusions. */
  committedCapitalMinor: bigint;
  /** RESERVE_THEN_PAY only. */
  reservedCapitalMinor?: bigint;
  /** `min(cutoffAt, early-close time)`. */
  closeAt: Date;
  /** RESERVE_THEN_PAY: end of the 72-h payment window (required while COLLECTING). */
  collectionEndsAt?: Date | null;
  now: Date;
  /** PENDING_PAYMENT pre-orders whose payment started before closeAt. */
  pendingPaymentCount: number;
  /** Open (unreviewed) RiskSignal codes on the batch. */
  openRiskSignals: readonly string[];
  graceMinutes?: number;
}

/**
 * Pure close evaluator. The worker calls it under `SELECT … FOR UPDATE` and applies the
 * outcome; it is idempotent because it reads only current totals and the clock.
 * Evaluated states: LIVE, PAUSED, CLOSING (and COLLECTING for RESERVE_THEN_PAY).
 */
export function evaluateBatchFunding(input: EvaluateBatchFundingInput): BatchFundingDecision {
  const evaluable: readonly BatchStatus[] = ['LIVE', 'PAUSED', 'CLOSING', 'COLLECTING'];
  if (!evaluable.includes(input.batchStatus)) {
    throw new DomainError(
      'BATCH_NOT_EVALUABLE',
      `A batch in ${input.batchStatus} is not evaluated for funding.`,
    );
  }
  const nowMs = input.now.getTime();
  const reserveThenPay = input.paymentMode === 'RESERVE_THEN_PAY';

  if (input.batchStatus === 'COLLECTING') {
    if (!reserveThenPay) {
      throw new DomainError('BATCH_NOT_EVALUABLE', 'Only RESERVE_THEN_PAY batches collect.');
    }
    if (!input.collectionEndsAt) {
      throw new DomainError('COLLECTION_WINDOW_MISSING', 'collectionEndsAt is required while COLLECTING.');
    }
    if (nowMs < input.collectionEndsAt.getTime()) return { outcome: 'OPEN' };
    return decideOnCapital(input);
  }

  if (reserveThenPay) {
    const reserved = input.reservedCapitalMinor ?? 0n;
    const earlyCollect =
      (input.batchStatus === 'LIVE' || input.batchStatus === 'CLOSING') &&
      reserved >= applyBps(input.targetCapitalMinor, RESERVE_EARLY_COLLECT_BPS, 'CEIL');
    if (nowMs < input.closeAt.getTime() && !earlyCollect) return { outcome: 'OPEN' };
    // PAUSED → COLLECTING is not an edge (§10.3): for a paused batch the caller applies
    // PAUSED → LIVE → COLLECTING (both listed edges) rather than failing a met goal.
    if (reserved >= input.targetCapitalMinor) {
      return { outcome: 'COLLECTING' };
    }
    return { outcome: 'FAILED', reason: 'BELOW_TARGET' };
  }

  if (nowMs < input.closeAt.getTime()) return { outcome: 'OPEN' };
  const graceMinutes = input.graceMinutes ?? DEFAULT_PAYMENT_GRACE_MINUTES;
  const graceEndsMs = input.closeAt.getTime() + graceMinutes * 60_000;
  if (input.pendingPaymentCount > 0 && nowMs < graceEndsMs) {
    return { outcome: 'AWAIT_PAYMENT_GRACE', until: new Date(graceEndsMs) };
  }
  // After the grace, pending payments are expired by the caller and do not count.
  return decideOnCapital(input);
}

function decideOnCapital(input: EvaluateBatchFundingInput): BatchFundingDecision {
  if (input.committedCapitalMinor < input.targetCapitalMinor) {
    return { outcome: 'FAILED', reason: 'BELOW_TARGET' };
  }
  const openSignals = FUNDING_REVIEW_SIGNAL_CODES.filter((c) => input.openRiskSignals.includes(c));
  if (openSignals.length > 0) return { outcome: 'NEEDS_REVIEW', openSignals: [...openSignals] };
  return { outcome: 'FUNDED' };
}

// ---------------------------------------------------------------------------
// Risk signals computed from funding data (§8.2)
// ---------------------------------------------------------------------------

export interface ConcentrationThresholds {
  /** Top-N buyers whose combined share is tested (default 5). */
  topN: number;
  /** Combined share of the top-N above which the signal fires (default 2500 = 25 %). */
  topNMaxBps: number;
  /** Share of a single buyer above which the signal fires (default 1000 = 10 %). */
  singleBuyerMaxBps: number;
}

export const DEFAULT_CONCENTRATION_THRESHOLDS: ConcentrationThresholds = Object.freeze({
  topN: 5,
  topNMaxBps: 2500,
  singleBuyerMaxBps: 1000,
});

export interface ConcentrationResult {
  triggered: boolean;
  topNShareBps: number;
  topBuyerShareBps: number;
  topBuyerId: string | null;
  /** Buyer ids of the top-N, largest first (ties by buyer id for determinism). */
  topBuyerIds: string[];
}

/**
 * CONCENTRATION: top-5 buyers > 25 % of committed capital, or one buyer > 10 %. Contributions
 * are grouped by buyer; pass only counted (CLEAR, counting-status) pre-orders. Shares are
 * rounded down, and the test is strictly "greater than" on exact values (no rounding bias).
 * Note: with five or fewer buyers the top-5 share is 100 %, so small batches always need review.
 */
export function detectConcentration(
  contributions: readonly { buyerId: string; amountMinor: bigint }[],
  thresholds: ConcentrationThresholds = DEFAULT_CONCENTRATION_THRESHOLDS,
): ConcentrationResult {
  const byBuyer = new Map<string, bigint>();
  let total = 0n;
  for (const c of contributions) {
    if (c.amountMinor < 0n) {
      throw new DomainError('INVALID_MONEY_AMOUNT', 'Contributions must not be negative.');
    }
    byBuyer.set(c.buyerId, (byBuyer.get(c.buyerId) ?? 0n) + c.amountMinor);
    total += c.amountMinor;
  }
  if (total === 0n) {
    return { triggered: false, topNShareBps: 0, topBuyerShareBps: 0, topBuyerId: null, topBuyerIds: [] };
  }
  const ranked = [...byBuyer.entries()].sort((a, b) => {
    if (a[1] !== b[1]) return a[1] > b[1] ? -1 : 1;
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });
  const top = ranked.slice(0, thresholds.topN);
  const topSum = top.reduce((acc, [, amount]) => acc + amount, 0n);
  const first = ranked[0];
  const topBuyerAmount = first ? first[1] : 0n;

  const exceeds = (part: bigint, limitBps: number): boolean =>
    part * BPS_DENOMINATOR > total * BigInt(limitBps);

  return {
    triggered: exceeds(topSum, thresholds.topNMaxBps) || exceeds(topBuyerAmount, thresholds.singleBuyerMaxBps),
    topNShareBps: bpsOf(topSum, total),
    topBuyerShareBps: bpsOf(topBuyerAmount, total),
    topBuyerId: first ? first[0] : null,
    topBuyerIds: top.map(([id]) => id),
  };
}

export interface LateSurgeThresholds {
  /** Window before cutoff (default 6 h). */
  windowMs: number;
  /** "New account" age limit at order time (default 7 days). */
  newAccountMaxAgeMs: number;
  /** Share of committed capital above which the signal fires (default 3000 = 30 %). */
  maxShareBps: number;
}

export const DEFAULT_LATE_SURGE_THRESHOLDS: LateSurgeThresholds = Object.freeze({
  windowMs: 6 * 3_600_000,
  newAccountMaxAgeMs: 7 * 86_400_000,
  maxShareBps: 3000,
});

/**
 * LATE_SURGE: > 30 % of committed capital arrived in the final 6 h before cutoff from accounts
 * younger than 7 days (age measured at the pre-order's `confirmedAt`).
 */
export function detectLateSurge(
  input: {
    cutoffAt: Date;
    contributions: readonly { amountMinor: bigint; confirmedAt: Date; buyerAccountCreatedAt: Date }[];
  },
  thresholds: LateSurgeThresholds = DEFAULT_LATE_SURGE_THRESHOLDS,
): { triggered: boolean; surgeCapitalMinor: bigint; surgeShareBps: number } {
  const cutoffMs = input.cutoffAt.getTime();
  let total = 0n;
  let surge = 0n;
  for (const c of input.contributions) {
    total += c.amountMinor;
    const at = c.confirmedAt.getTime();
    const inWindow = at <= cutoffMs && at > cutoffMs - thresholds.windowMs;
    const newAccount = at - c.buyerAccountCreatedAt.getTime() < thresholds.newAccountMaxAgeMs;
    if (inWindow && newAccount) surge += c.amountMinor;
  }
  if (total === 0n) return { triggered: false, surgeCapitalMinor: 0n, surgeShareBps: 0 };
  return {
    triggered: surge * BPS_DENOMINATOR > total * BigInt(thresholds.maxShareBps),
    surgeCapitalMinor: surge,
    surgeShareBps: bpsOf(surge, total),
  };
}

// ---------------------------------------------------------------------------
// Public progress (Plan 03 D11)
// ---------------------------------------------------------------------------

/**
 * Funding progress in bps of target, rounded down (never overstated). Not capped: overfunded
 * batches report > 10000. A zero target yields 0.
 */
export function fundingProgressBps(committedCapitalMinor: bigint, targetCapitalMinor: bigint): number {
  if (targetCapitalMinor <= 0n) return 0;
  return Number(divideRounded(committedCapitalMinor * BPS_DENOMINATOR, targetCapitalMinor, 'FLOOR'));
}

export const PROGRESS_PUBLIC_MIN_BPS = 1000;
export const PROGRESS_PUBLIC_MIN_BUYERS = 10;

/**
 * Progress and counts become public from 10 % or 10 buyers and are never hidden again: once
 * `progressPublicAt` is set it stays public even if refunds drop the numbers.
 */
export function isProgressPublic(input: {
  committedCapitalMinor: bigint;
  targetCapitalMinor: bigint;
  buyerCount: number;
  progressPublicAt?: Date | null;
}): boolean {
  if (input.progressPublicAt) return true;
  return (
    fundingProgressBps(input.committedCapitalMinor, input.targetCapitalMinor) >= PROGRESS_PUBLIC_MIN_BPS ||
    input.buyerCount >= PROGRESS_PUBLIC_MIN_BUYERS
  );
}
