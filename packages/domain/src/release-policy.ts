import { DomainError } from './errors.js';
import { allocateMinor, applyBps, BPS_DENOMINATOR, divideRounded } from './money.js';
import type { SellerTier } from './vocabulary.js';

/**
 * Settlement release policy to the seller (Plan 02 §6.4, round-2 joint version with
 * Plan 03 D4). It is copied into the immutable batch terms, so buyers see exactly
 * what was agreed. All numbers are recommendations (D-2, D-4, D-5, D-7) and live in
 * {@link ReleasePolicyConfig}; callers pass env/admin overrides.
 */
export interface ReleasePolicy {
  /** Tranche A, released at FUNDED against a verified supplier PO. */
  advanceBps: number;
  /** Tranche B, released at first handover; all fees and withholdings come out of it. */
  dispatchBps: number;
  /** Tranche C, released after delivery + return window with no open grievance. */
  holdbackBps: number;
  advanceRequiresPo: boolean;
  buyerProtectionCapMinor: bigint;
  /** Pre-order size cap on advance-taking batches (§6.4 rule 4); null when advanceBps = 0. */
  maxPreorderTotalMinor: bigint | null;
}

export interface TierReleaseConfig {
  /** Highest Tranche A the tier may take. */
  maxAdvanceBps: number;
  /** Tranche A used when the seller/admin does not request a value. */
  defaultAdvanceBps: number;
  /** Minimum (and default) holdback. */
  holdbackBps: number;
  /** Batch goal cap (`SellerProfile.maxBatchTargetMinor` default). */
  maxBatchTargetMinor: bigint;
  /** Live batches allowed at once (`SellerProfile.maxLiveBatches` default). */
  maxLiveBatches: number;
}

export interface ReleasePolicyConfig {
  tiers: Readonly<Record<SellerTier, TierReleaseConfig>>;
  /** HunchLabs Buyer Protection cap per pre-order (D-5): ₹5,000. */
  buyerProtectionCapMinor: bigint;
  /** Pre-order cap on advance-taking batches (§6.4 rule 4): ₹10,000. */
  advanceBatchMaxPreorderTotalMinor: bigint;
  advanceRequiresPo: boolean;
}

export const DEFAULT_RELEASE_POLICY_CONFIG: ReleasePolicyConfig = Object.freeze({
  tiers: Object.freeze({
    // Every Founding Maker and every first batch: ≤ 30 % at FUNDED / 60 % at dispatch / 10 % after delivery.
    NEW: Object.freeze({
      maxAdvanceBps: 3000,
      defaultAdvanceBps: 3000,
      holdbackBps: 1000,
      maxBatchTargetMinor: 15_000_000n, // ₹1,50,000
      maxLiveBatches: 1,
    }),
    // ≥ 1 batch delivered on time, grievance rate < 3 %: ≤ 50/40/10.
    ESTABLISHED: Object.freeze({
      maxAdvanceBps: 5000,
      defaultAdvanceBps: 5000,
      holdbackBps: 1000,
      maxBatchTargetMinor: 50_000_000n, // ₹5,00,000
      maxLiveBatches: 3,
    }),
    // Admin-set: advance ≤ 70 %, rest minus 10 % at dispatch, 10 % holdback, goal ≤ ₹15,00,000.
    // The plan gives no live-batch count or default advance for TRUSTED; 5 live batches and the
    // ESTABLISHED default advance (50 %) are placeholders until an admin sets them.
    TRUSTED: Object.freeze({
      maxAdvanceBps: 7000,
      defaultAdvanceBps: 5000,
      holdbackBps: 1000,
      maxBatchTargetMinor: 150_000_000n, // ₹15,00,000
      maxLiveBatches: 5,
    }),
  }),
  buyerProtectionCapMinor: 500_000n, // ₹5,000
  advanceBatchMaxPreorderTotalMinor: 1_000_000n, // ₹10,000
  advanceRequiresPo: true,
});

function assertBps(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new DomainError('INVALID_BPS', `${label} must be an integer between 0 and 10000.`);
  }
}

/**
 * Largest pre-order total for which the advance share stays within Buyer Protection:
 * min(configured cap, floor(cap × 10000 / advanceBps)). For NEW (30 %) this is the
 * configured ₹10,000; for TRUSTED at 70 % it tightens to ₹7,142.85 so that "full refund"
 * stays literally true (§6.4 rule 4 generalised; interpretation).
 */
export function maxPreorderTotalForAdvance(
  advanceBps: number,
  config: ReleasePolicyConfig = DEFAULT_RELEASE_POLICY_CONFIG,
): bigint | null {
  assertBps(advanceBps, 'advanceBps');
  if (advanceBps === 0) return null;
  const exposureBound = divideRounded(
    config.buyerProtectionCapMinor * BPS_DENOMINATOR,
    BigInt(advanceBps),
    'FLOOR',
  );
  return exposureBound < config.advanceBatchMaxPreorderTotalMinor
    ? exposureBound
    : config.advanceBatchMaxPreorderTotalMinor;
}

export interface BuildReleasePolicyOptions {
  /** Tranche A requested by the seller/admin; defaults to the tier default. 0 opts out. */
  requestedAdvanceBps?: number;
  config?: ReleasePolicyConfig;
}

/**
 * Builds the release policy for a batch: `dispatchBps = 10000 − advanceBps − holdbackBps`.
 * Throws `ADVANCE_EXCEEDS_TIER` if the requested advance is above the tier maximum.
 */
export function buildReleasePolicy(tier: SellerTier, options: BuildReleasePolicyOptions = {}): ReleasePolicy {
  const config = options.config ?? DEFAULT_RELEASE_POLICY_CONFIG;
  const tierConfig = config.tiers[tier];
  const advanceBps = options.requestedAdvanceBps ?? tierConfig.defaultAdvanceBps;
  assertBps(advanceBps, 'advanceBps');
  if (advanceBps > tierConfig.maxAdvanceBps) {
    throw new DomainError(
      'ADVANCE_EXCEEDS_TIER',
      `A ${tier} seller may take at most ${tierConfig.maxAdvanceBps} bps at FUNDED.`,
    );
  }
  const holdbackBps = tierConfig.holdbackBps;
  const dispatchBps = 10_000 - advanceBps - holdbackBps;
  if (dispatchBps < 0) {
    throw new DomainError('INVALID_RELEASE_POLICY', 'Advance and holdback exceed 100 %.');
  }
  return {
    advanceBps,
    dispatchBps,
    holdbackBps,
    advanceRequiresPo: config.advanceRequiresPo,
    buyerProtectionCapMinor: config.buyerProtectionCapMinor,
    maxPreorderTotalMinor: maxPreorderTotalForAdvance(advanceBps, config),
  };
}

export type ReleasePolicyViolation =
  | 'BPS_OUT_OF_RANGE'
  | 'BPS_SUM_NOT_10000'
  | 'ADVANCE_EXCEEDS_TIER'
  | 'HOLDBACK_BELOW_TIER_MINIMUM'
  | 'ADVANCE_REQUIRES_PO'
  | 'PREORDER_CAP_REQUIRED_FOR_ADVANCE'
  | 'PREORDER_CAP_EXCEEDS_LIMIT'
  | 'ADVANCE_EXPOSURE_EXCEEDS_BUYER_PROTECTION'
  | 'BUYER_PROTECTION_CAP_NEGATIVE';

/** Validates a (possibly hand-edited) policy against the tier rules. Empty = valid. */
export function releasePolicyViolations(
  policy: ReleasePolicy,
  tier: SellerTier,
  config: ReleasePolicyConfig = DEFAULT_RELEASE_POLICY_CONFIG,
): ReleasePolicyViolation[] {
  const violations: ReleasePolicyViolation[] = [];
  const parts = [policy.advanceBps, policy.dispatchBps, policy.holdbackBps];
  if (parts.some((p) => !Number.isInteger(p) || p < 0 || p > 10_000)) {
    violations.push('BPS_OUT_OF_RANGE');
  }
  if (parts.reduce((a, b) => a + b, 0) !== 10_000) {
    violations.push('BPS_SUM_NOT_10000');
  }
  const tierConfig = config.tiers[tier];
  if (policy.advanceBps > tierConfig.maxAdvanceBps) {
    violations.push('ADVANCE_EXCEEDS_TIER');
  }
  if (policy.holdbackBps < tierConfig.holdbackBps) {
    violations.push('HOLDBACK_BELOW_TIER_MINIMUM');
  }
  if (policy.buyerProtectionCapMinor < 0n) {
    violations.push('BUYER_PROTECTION_CAP_NEGATIVE');
  }
  if (policy.advanceBps > 0) {
    if (!policy.advanceRequiresPo) violations.push('ADVANCE_REQUIRES_PO');
    if (policy.maxPreorderTotalMinor === null) {
      violations.push('PREORDER_CAP_REQUIRED_FOR_ADVANCE');
    } else {
      if (policy.maxPreorderTotalMinor > config.advanceBatchMaxPreorderTotalMinor) {
        violations.push('PREORDER_CAP_EXCEEDS_LIMIT');
      }
      if (applyBps(policy.maxPreorderTotalMinor, policy.advanceBps) > policy.buyerProtectionCapMinor) {
        violations.push('ADVANCE_EXPOSURE_EXCEEDS_BUYER_PROTECTION');
      }
    }
  }
  return violations;
}

export interface TrancheSplit {
  advanceMinor: bigint;
  dispatchMinor: bigint;
  holdbackMinor: bigint;
}

/** Splits an amount into Tranches A/B/C by the policy weights; the sum is preserved exactly. */
export function splitIntoTranches(totalMinor: bigint, policy: ReleasePolicy): TrancheSplit {
  const [advanceMinor = 0n, dispatchMinor = 0n, holdbackMinor = 0n] = allocateMinor(totalMinor, [
    policy.advanceBps,
    policy.dispatchBps,
    policy.holdbackBps,
  ]);
  return { advanceMinor, dispatchMinor, holdbackMinor };
}

/**
 * Tranche A is released in whole pre-order shares: Route releases whole transfers (§6.4), and each
 * pre-order's held ADVANCE transfer is `advanceBps` of what that buyer paid. A target is met with
 * a subset of the shares: largest first, skipping any share that would overshoot. The total never
 * exceeds the target and falls short of it by less than the smallest skipped share. Ties keep the
 * caller's order (oldest pre-order first), so the same shares and target always give the same
 * selection, and re-planning with the selected total picks exactly the same shares again.
 */
export function selectAdvanceShares<T extends { amountMinor: bigint }>(
  shares: readonly T[],
  targetMinor: bigint,
): { selected: T[]; totalMinor: bigint } {
  const ordered = shares
    .map((share, index) => ({ share, index }))
    .sort((a, b) => (a.share.amountMinor === b.share.amountMinor ? a.index - b.index : a.share.amountMinor > b.share.amountMinor ? -1 : 1));
  const selected: T[] = [];
  let totalMinor = 0n;
  for (const { share } of ordered) {
    if (share.amountMinor <= 0n || totalMinor + share.amountMinor > targetMinor) continue;
    selected.push(share);
    totalMinor += share.amountMinor;
  }
  return { selected, totalMinor };
}

/**
 * Tranche A for one request (§6.4 rule 1). The cap is the held shares (`advanceBps` of each
 * counted pre-order as paid, delivery included, so a full request can release every share),
 * never more than the verified supplier PO. The release is the whole shares that fit
 * min(requested, cap); the server plans with this and the seller form previews with it.
 */
export function planAdvanceRelease<T extends { amountMinor: bigint }>(input: {
  shares: readonly T[];
  requestedMinor: bigint;
  supplierPoAmountMinor: bigint;
}): { availableMinor: bigint; capMinor: bigint; targetMinor: bigint; selected: T[]; releaseMinor: bigint } {
  if (input.requestedMinor < 0n || input.supplierPoAmountMinor < 0n) {
    throw new DomainError('INVALID_MONEY_AMOUNT', 'Amounts must not be negative.');
  }
  const availableMinor = input.shares.reduce((sum, share) => sum + (share.amountMinor > 0n ? share.amountMinor : 0n), 0n);
  const capMinor = availableMinor < input.supplierPoAmountMinor ? availableMinor : input.supplierPoAmountMinor;
  const targetMinor = capMinor < input.requestedMinor ? capMinor : input.requestedMinor;
  const { selected, totalMinor } = selectAdvanceShares(input.shares, targetMinor);
  return { availableMinor, capMinor, targetMinor, selected, releaseMinor: totalMinor };
}

/** Tier the advance is allowed for (> 0 and ≤ tier max). */
export function tierAllowsAdvance(
  tier: SellerTier,
  advanceBps: number,
  config: ReleasePolicyConfig = DEFAULT_RELEASE_POLICY_CONFIG,
): boolean {
  return advanceBps > 0 && advanceBps <= config.tiers[tier].maxAdvanceBps;
}
