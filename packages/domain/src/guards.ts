import {
  DEFAULT_RELEASE_POLICY_CONFIG,
  type ReleasePolicyConfig,
  tierAllowsAdvance,
} from './release-policy.js';
import {
  BATCH_ACTIVE_STATUSES,
  BATCH_BUYER_CANCELLABLE_STATUSES,
  BATCH_MONEY_STATUSES,
  type BatchStatus,
  type PreorderStatus,
  type ProductStatus,
  type SellerVerificationStatus,
  type TermsVersionStatus,
} from './state-machines.js';
import {
  FUNDING_REVIEW_SIGNAL_CODES,
  type BatchPaymentMode,
  type LinkedAccountStatus,
  type PayoutAccountStatus,
  type PayoutType,
  type SellerTier,
} from './vocabulary.js';

/**
 * Preconditions for state transitions. Every guard returns the list of reason codes that
 * block the action; an empty array means "allowed". Reason codes are stable strings so the
 * API can surface them in `error.details.reasons`.
 */

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Seller verification
// ---------------------------------------------------------------------------

export type SellerResubmissionBlocker = 'NOT_REJECTED' | 'RESUBMISSION_COOLDOWN';

/** REJECTED → SUBMITTED only after `cooldownDays` (default 30) or when an admin re-opens (§10.1). */
export function sellerResubmissionBlockers(input: {
  status: SellerVerificationStatus;
  rejectedAt: Date | null;
  now: Date;
  adminReopened?: boolean;
  cooldownDays?: number;
}): SellerResubmissionBlocker[] {
  if (input.status !== 'REJECTED') return ['NOT_REJECTED'];
  if (input.adminReopened) return [];
  const cooldownMs = (input.cooldownDays ?? 30) * DAY_MS;
  if (input.rejectedAt && input.now.getTime() - input.rejectedAt.getTime() < cooldownMs) {
    return ['RESUBMISSION_COOLDOWN'];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Product
// ---------------------------------------------------------------------------

export type ProductArchiveBlocker = 'PRODUCT_NOT_APPROVED' | 'ACTIVE_BATCH_EXISTS';

/** APPROVED → ARCHIVED only when no batch is active (see `BATCH_ACTIVE_STATUSES`). */
export function productArchiveBlockers(input: {
  productStatus: ProductStatus;
  batchStatuses: readonly BatchStatus[];
}): ProductArchiveBlocker[] {
  const blockers: ProductArchiveBlocker[] = [];
  if (input.productStatus !== 'APPROVED') blockers.push('PRODUCT_NOT_APPROVED');
  if (input.batchStatuses.some((s) => BATCH_ACTIVE_STATUSES.includes(s))) {
    blockers.push('ACTIVE_BATCH_EXISTS');
  }
  return blockers;
}

// ---------------------------------------------------------------------------
// Batch publish / funding / cancellation
// ---------------------------------------------------------------------------

export type BatchPublishBlocker =
  | 'BATCH_NOT_APPROVED'
  | 'SELLER_NOT_VERIFIED'
  | 'LINKED_ACCOUNT_NOT_ACTIVATED'
  | 'PRODUCT_NOT_APPROVED'
  | 'TERMS_NOT_PUBLISHED'
  | 'SELLER_RISK_HOLD'
  | 'SELLER_LIVE_BATCH_LIMIT';

/**
 * §10.3 publish guard: seller VERIFIED, linked account ACTIVATED (not needed for
 * RESERVE_THEN_PAY), product APPROVED, terms PUBLISHED. The publish use case freezes the
 * terms (DRAFT → PUBLISHED) in the same transaction and evaluates this guard on the result.
 * Optional inputs add the seller-tier live-batch cap (§3.6) and the seller risk hold.
 */
export function batchPublishBlockers(input: {
  batchStatus?: BatchStatus;
  sellerVerificationStatus: SellerVerificationStatus;
  linkedAccountStatus: LinkedAccountStatus | null;
  productStatus: ProductStatus;
  termsStatus: TermsVersionStatus;
  paymentMode: BatchPaymentMode;
  sellerRiskHold?: boolean;
  liveBatchCount?: number;
  maxLiveBatches?: number;
}): BatchPublishBlocker[] {
  const blockers: BatchPublishBlocker[] = [];
  if (input.batchStatus !== undefined && input.batchStatus !== 'APPROVED') {
    blockers.push('BATCH_NOT_APPROVED');
  }
  if (input.sellerVerificationStatus !== 'VERIFIED') blockers.push('SELLER_NOT_VERIFIED');
  if (input.paymentMode !== 'RESERVE_THEN_PAY' && input.linkedAccountStatus !== 'ACTIVATED') {
    blockers.push('LINKED_ACCOUNT_NOT_ACTIVATED');
  }
  if (input.productStatus !== 'APPROVED') blockers.push('PRODUCT_NOT_APPROVED');
  if (input.termsStatus !== 'PUBLISHED') blockers.push('TERMS_NOT_PUBLISHED');
  if (input.sellerRiskHold) blockers.push('SELLER_RISK_HOLD');
  if (
    input.liveBatchCount !== undefined &&
    input.maxLiveBatches !== undefined &&
    input.liveBatchCount >= input.maxLiveBatches
  ) {
    blockers.push('SELLER_LIVE_BATCH_LIMIT');
  }
  return blockers;
}

export type BatchFundedBlocker =
  | 'BELOW_TARGET'
  | 'CONCENTRATION_REVIEW_OPEN'
  | 'LATE_SURGE_REVIEW_OPEN'
  | 'PAYMENTS_PENDING_IN_GRACE';

/**
 * §10.3 FUNDED guard: committed capital (after risk exclusions) ≥ target, no unreviewed
 * CONCENTRATION / LATE_SURGE signal, and no pending payments inside the post-cutoff grace.
 */
export function batchFundedBlockers(input: {
  committedCapitalMinor: bigint;
  targetCapitalMinor: bigint;
  openReviewSignals: readonly string[];
  pendingPaymentsWithinGrace: number;
}): BatchFundedBlocker[] {
  const blockers: BatchFundedBlocker[] = [];
  if (input.committedCapitalMinor < input.targetCapitalMinor) blockers.push('BELOW_TARGET');
  for (const code of FUNDING_REVIEW_SIGNAL_CODES) {
    if (input.openReviewSignals.includes(code)) {
      blockers.push(code === 'CONCENTRATION' ? 'CONCENTRATION_REVIEW_OPEN' : 'LATE_SURGE_REVIEW_OPEN');
    }
  }
  if (input.pendingPaymentsWithinGrace > 0) blockers.push('PAYMENTS_PENDING_IN_GRACE');
  return blockers;
}

/**
 * Whether `CANCELLED` must continue to `REFUNDING`: true when the batch was cancelled from a
 * state in which buyer money may exist (LIVE…IN_PRODUCTION) and at least one paid pre-order
 * exists. Pre-publish cancellations are terminal.
 */
export function batchCancellationRequiresRefund(input: {
  cancelledFrom: BatchStatus;
  paidPreorderCount: number;
}): boolean {
  return BATCH_MONEY_STATUSES.includes(input.cancelledFrom) && input.paidPreorderCount > 0;
}

// ---------------------------------------------------------------------------
// Pre-order cancellation by the buyer (§5.5)
// ---------------------------------------------------------------------------

export type PreorderBuyerCancelBlocker =
  | 'PREORDER_NOT_CANCELLABLE'
  | 'BATCH_NOT_CANCELLABLE'
  | 'BATCH_CLOSED';

/**
 * One-click, fee-free buyer cancellation: pre-order CONFIRMED (or RESERVED for
 * RESERVE_THEN_PAY, interpretation of "any time before the window"), batch LIVE/PAUSED/CLOSING
 * and `now < closeAt`.
 */
export function preorderBuyerCancelBlockers(input: {
  preorderStatus: PreorderStatus;
  batchStatus: BatchStatus;
  now: Date;
  closeAt: Date;
}): PreorderBuyerCancelBlocker[] {
  const blockers: PreorderBuyerCancelBlocker[] = [];
  if (input.preorderStatus !== 'CONFIRMED' && input.preorderStatus !== 'RESERVED') {
    blockers.push('PREORDER_NOT_CANCELLABLE');
  }
  if (!BATCH_BUYER_CANCELLABLE_STATUSES.includes(input.batchStatus)) {
    blockers.push('BATCH_NOT_CANCELLABLE');
  }
  if (input.now.getTime() >= input.closeAt.getTime()) blockers.push('BATCH_CLOSED');
  return blockers;
}

export function canBuyerCancelPreorder(input: {
  preorderStatus: PreorderStatus;
  batchStatus: BatchStatus;
  now: Date;
  closeAt: Date;
}): boolean {
  return preorderBuyerCancelBlockers(input).length === 0;
}

// ---------------------------------------------------------------------------
// Payout release (I-6)
// ---------------------------------------------------------------------------

export type PayoutReleaseBlocker =
  | 'BATCH_NOT_DISPATCHING'
  | 'BATCH_NOT_DELIVERED'
  | 'BATCH_NOT_FUNDED'
  | 'ADVANCE_NOT_IN_TERMS'
  | 'ADVANCE_NOT_ALLOWED_FOR_TIER'
  | 'SUPPLIER_PO_NOT_VERIFIED'
  | 'APPROVAL_MISSING'
  | 'MAKER_CHECKER_VIOLATION'
  | 'PAYOUT_ACCOUNT_NOT_VERIFIED'
  | 'PAYOUT_ACCOUNT_COOLING_OFF'
  | 'LINKED_ACCOUNT_NOT_ACTIVATED'
  | 'SELLER_RISK_HOLD'
  | 'BATCH_RISK_HOLD';

/** Batch states in which a DISPATCH_RELEASE may execute ("DISPATCHING or later"). */
export const PAYOUT_DISPATCH_RELEASE_BATCH_STATUSES: readonly BatchStatus[] = [
  'DISPATCHING',
  'DISPATCHED',
  'DELIVERED',
];
/**
 * Batch states in which a HOLDBACK_RELEASE may execute. Interpretation: the holdback is
 * released "after DELIVERED + return window" (§6.3/§7.1 step 8), and batch DELIVERED already
 * means "all shipments terminal + return window over" (§10.3).
 */
export const PAYOUT_HOLDBACK_RELEASE_BATCH_STATUSES: readonly BatchStatus[] = ['DELIVERED'];
/**
 * Batch states in which a PRODUCTION_ADVANCE (Tranche A) may execute. Literal I-6: "the batch
 * is FUNDED" — once the seller confirms production start (IN_PRODUCTION) the advance window is
 * closed, so the application must release Tranche A before allowing that transition.
 */
export const PAYOUT_ADVANCE_BATCH_STATUSES: readonly BatchStatus[] = ['FUNDED'];

/**
 * I-6: no Payout reaches RELEASING unless every condition holds. Approval is required for
 * every payout type (the Payout machine passes through APPROVED); requester ≠ approver
 * whenever a human requester exists (system-scheduled payouts have `requestedById = null`).
 */
export function payoutReleaseBlockers(input: {
  payoutType: PayoutType;
  batchStatus: BatchStatus;
  advanceBps: number;
  sellerTier: SellerTier;
  supplierPoVerified?: boolean;
  requestedById: string | null;
  approvedById: string | null;
  payoutAccountStatus: PayoutAccountStatus | null;
  payoutAccountCoolingOffUntil: Date | null;
  linkedAccountStatus: LinkedAccountStatus | null;
  sellerRiskHold: boolean;
  batchRiskHold: boolean;
  now: Date;
  config?: ReleasePolicyConfig;
}): PayoutReleaseBlocker[] {
  const blockers: PayoutReleaseBlocker[] = [];
  const config = input.config ?? DEFAULT_RELEASE_POLICY_CONFIG;

  switch (input.payoutType) {
    case 'DISPATCH_RELEASE':
      if (!PAYOUT_DISPATCH_RELEASE_BATCH_STATUSES.includes(input.batchStatus)) {
        blockers.push('BATCH_NOT_DISPATCHING');
      }
      break;
    case 'HOLDBACK_RELEASE':
      if (!PAYOUT_HOLDBACK_RELEASE_BATCH_STATUSES.includes(input.batchStatus)) {
        blockers.push('BATCH_NOT_DELIVERED');
      }
      break;
    case 'PRODUCTION_ADVANCE':
      if (!PAYOUT_ADVANCE_BATCH_STATUSES.includes(input.batchStatus)) {
        blockers.push('BATCH_NOT_FUNDED');
      }
      if (input.advanceBps <= 0) {
        blockers.push('ADVANCE_NOT_IN_TERMS');
      } else if (!tierAllowsAdvance(input.sellerTier, input.advanceBps, config)) {
        blockers.push('ADVANCE_NOT_ALLOWED_FOR_TIER');
      }
      if (input.supplierPoVerified !== true) blockers.push('SUPPLIER_PO_NOT_VERIFIED');
      break;
    default: {
      const exhaustive: never = input.payoutType;
      throw new Error(`Unknown payout type ${String(exhaustive)}`);
    }
  }

  if (input.approvedById === null) {
    blockers.push('APPROVAL_MISSING');
  } else if (input.requestedById !== null && input.requestedById === input.approvedById) {
    blockers.push('MAKER_CHECKER_VIOLATION');
  }
  if (input.payoutAccountStatus !== 'VERIFIED') blockers.push('PAYOUT_ACCOUNT_NOT_VERIFIED');
  if (
    input.payoutAccountCoolingOffUntil !== null &&
    input.payoutAccountCoolingOffUntil.getTime() > input.now.getTime()
  ) {
    blockers.push('PAYOUT_ACCOUNT_COOLING_OFF');
  }
  if (input.linkedAccountStatus !== 'ACTIVATED') blockers.push('LINKED_ACCOUNT_NOT_ACTIVATED');
  if (input.sellerRiskHold) blockers.push('SELLER_RISK_HOLD');
  if (input.batchRiskHold) blockers.push('BATCH_RISK_HOLD');
  return blockers;
}

// ---------------------------------------------------------------------------
// Refund retries (§6.7)
// ---------------------------------------------------------------------------

/** FAILED → PROCESSING is allowed while `attempts < maxAttempts` (default 3). */
export function refundRetryAllowed(attempts: number, maxAttempts = 3): boolean {
  return attempts < maxAttempts;
}
