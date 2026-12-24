/**
 * Goal calculator / audience-fit check for the batch builder (Plan 03 G20 and §4.4).
 *
 *   suggested_max_goal_units = engaged_reach × expected_conversion
 *     past buyers (WhatsApp)  × 15%
 *     interest-list sign-ups  × 15%
 *     10% of Instagram followers (warm) × 5%
 *     other contacts (cold)   × 1%
 *
 * Bounds: lower = MOQ × unit cost (the run must be paid for), upper = min(tier cap, suggested
 * units × price per unit). Also shows when each part is paid and the production cash gap the maker
 * funds after the advance. These are estimates for sizing only; they never promise a batch fills.
 * All money is integer paise.
 */
import { bpsShareMinor } from '@/lib/public-data/claims';

export const CONVERSION_BPS = {
  pastBuyers: 1_500,
  interestSignups: 1_500,
  /** Applied to the 10% of followers a story or reel reaches. */
  warmFollowers: 500,
  cold: 100,
} as const;

/** Share of Instagram followers counted as reached (10%). */
export const FOLLOWER_REACH_BPS = 1_000;

export interface AudienceInput {
  pastBuyers: number;
  instagramFollowers: number;
  interestSignups: number;
  coldContacts?: number;
}

export interface GoalCalculatorInput {
  audience: AudienceInput;
  /** Selling price per base unit, GST-inclusive (paise). */
  unitPriceMinor: number;
  /** Production cost per base unit (paise). */
  unitCostMinor: number;
  moqUnits: number;
  /** Seller's current per-batch cap (`maxBatchTargetMinor`). */
  tierCapMinor: number;
  /** Release policy (bps). */
  advanceBps: number;
  dispatchBps: number;
  holdbackBps: number;
  /** Supplier PO amount if known; Tranche A never exceeds it. */
  poAmountMinor?: number | null;
  /** The goal the maker is considering; tranches are illustrated at it (default: the lower bound). */
  goalMinor?: number | null;
}

export interface GoalCalculatorResult {
  engagedReach: number;
  suggestedMaxUnits: number;
  /** MOQ × unit cost. */
  lowerBoundMinor: number;
  /** min(tier cap, suggested units × unit price). */
  upperBoundMinor: number;
  /** The audience can plausibly cover at least the minimum run. */
  fits: boolean;
  /** The minimum run itself is above the seller's cap. */
  aboveCap: boolean;
  /** Units needed at the lower bound, and the interest-list target (≥ 1.5× units). */
  unitsAtLowerBound: number;
  interestTarget: number;
  productionCostMinor: number;
  /** Illustrated at `goalMinor` (or the lower bound): A capped at the PO, C = holdback, B = the rest. */
  tranches: { atGoalMinor: number; advanceMinor: number; dispatchMinor: number; holdbackMinor: number };
  /** Production cost the maker must fund themselves until dispatch (never negative). */
  cashGapMinor: number;
}

function safeCount(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Engaged reach in people: past buyers + 10% of followers + interest sign-ups (+ cold contacts). */
export function engagedReach(audience: AudienceInput): number {
  const followersReached = Math.floor((safeCount(audience.instagramFollowers) * FOLLOWER_REACH_BPS) / 10_000);
  return safeCount(audience.pastBuyers) + followersReached + safeCount(audience.interestSignups) + safeCount(audience.coldContacts);
}

/** Expected pre-ordered units from the audience (floor, integer arithmetic). */
export function suggestedMaxUnits(audience: AudienceInput): number {
  const followersReached = Math.floor((safeCount(audience.instagramFollowers) * FOLLOWER_REACH_BPS) / 10_000);
  const weighted =
    safeCount(audience.pastBuyers) * CONVERSION_BPS.pastBuyers +
    safeCount(audience.interestSignups) * CONVERSION_BPS.interestSignups +
    followersReached * CONVERSION_BPS.warmFollowers +
    safeCount(audience.coldContacts) * CONVERSION_BPS.cold;
  return Math.floor(weighted / 10_000);
}

export function computeGoalRange(input: GoalCalculatorInput): GoalCalculatorResult {
  const moq = safeCount(input.moqUnits);
  const unitPrice = Math.max(0, Math.floor(input.unitPriceMinor));
  const unitCost = Math.max(0, Math.floor(input.unitCostMinor));
  const reach = engagedReach(input.audience);
  const units = suggestedMaxUnits(input.audience);

  const productionCostMinor = moq * unitCost;
  const lowerBoundMinor = productionCostMinor;
  const upperBoundMinor = Math.min(Math.max(0, input.tierCapMinor), units * unitPrice);
  const unitsAtLowerBound = unitPrice > 0 ? Math.ceil(lowerBoundMinor / unitPrice) : 0;

  // Tranches are illustrated at the chosen goal, else at the smallest viable batch.
  const goalForTranches =
    input.goalMinor !== undefined && input.goalMinor !== null && input.goalMinor > 0 ? Math.floor(input.goalMinor) : lowerBoundMinor;
  let advanceMinor = bpsShareMinor(goalForTranches, Math.max(0, input.advanceBps));
  if (input.poAmountMinor !== undefined && input.poAmountMinor !== null && input.poAmountMinor >= 0) {
    advanceMinor = Math.min(advanceMinor, input.poAmountMinor);
  }
  const holdbackMinor = bpsShareMinor(goalForTranches, Math.max(0, input.holdbackBps));
  const dispatchMinor = Math.max(0, goalForTranches - advanceMinor - holdbackMinor);

  return {
    engagedReach: reach,
    suggestedMaxUnits: units,
    lowerBoundMinor,
    upperBoundMinor,
    fits: upperBoundMinor >= lowerBoundMinor && lowerBoundMinor > 0,
    aboveCap: lowerBoundMinor > input.tierCapMinor,
    unitsAtLowerBound,
    interestTarget: Math.ceil(unitsAtLowerBound * 1.5),
    productionCostMinor,
    tranches: { atGoalMinor: goalForTranches, advanceMinor, dispatchMinor, holdbackMinor },
    cashGapMinor: Math.max(0, productionCostMinor - advanceMinor),
  };
}
