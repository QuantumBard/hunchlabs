/**
 * Shared commerce vocabulary that is not a state machine (Plan 02 §9.2).
 * Values match the Prisma enums and the zod contracts exactly.
 */

export const SELLER_TIERS = ['NEW', 'ESTABLISHED', 'TRUSTED'] as const;
export type SellerTier = (typeof SELLER_TIERS)[number];

export const GST_REGISTRATION_MODES = ['REGULAR', 'COMPOSITION', 'UNREGISTERED_ENROLLED'] as const;
export type GstRegistrationMode = (typeof GST_REGISTRATION_MODES)[number];

export const LINKED_ACCOUNT_STATUSES = [
  'CREATED',
  'UNDER_REVIEW',
  'NEEDS_CLARIFICATION',
  'ACTIVATED',
  'SUSPENDED',
] as const;
export type LinkedAccountStatus = (typeof LINKED_ACCOUNT_STATUSES)[number];

export const PAYOUT_ACCOUNT_STATUSES = [
  'PENDING_VERIFICATION',
  'VERIFIED',
  'NAME_MISMATCH_REVIEW',
  'FAILED',
  'DISABLED',
] as const;
export type PayoutAccountStatus = (typeof PAYOUT_ACCOUNT_STATUSES)[number];

export const BATCH_PAYMENT_MODES = ['HELD_UPFRONT', 'RESERVE_THEN_PAY', 'UPI_BLOCK'] as const;
export type BatchPaymentMode = (typeof BATCH_PAYMENT_MODES)[number];

/** `Preorder.riskStatus`: HELD pre-orders are excluded from committed capital (I-3). */
export const PREORDER_RISK_STATUSES = ['CLEAR', 'HELD', 'VOIDED'] as const;
export type PreorderRiskStatus = (typeof PREORDER_RISK_STATUSES)[number];

export const PAYOUT_TYPES = ['PRODUCTION_ADVANCE', 'DISPATCH_RELEASE', 'HOLDBACK_RELEASE'] as const;
export type PayoutType = (typeof PAYOUT_TYPES)[number];

/** `RiskSignal.code` values (Plan 02 §8.2). */
export const RISK_SIGNAL_CODES = [
  'SELLER_MEMBER_PURCHASE',
  'LINKED_TO_SELLER',
  'SHARED_INSTRUMENT',
  'ADDRESS_CLUSTER',
  'CONCENTRATION',
  'LATE_SURGE',
  'NEW_ACCOUNT_VELOCITY',
] as const;
export type RiskSignalCode = (typeof RISK_SIGNAL_CODES)[number];

/** Signals that stop a batch from auto-transitioning to FUNDED until reviewed (§5.4). */
export const FUNDING_REVIEW_SIGNAL_CODES = ['CONCENTRATION', 'LATE_SURGE'] as const;
