import { WAITLIST_CATEGORY_HINTS } from '@hunchlabs/contracts';

/**
 * Seller waitlist auto-score (Plan 03 §7.3): audience × readiness × category fit, plus honest
 * move-up mechanics. It only orders weekly invite cohorts; the reward for referring another
 * maker is an earlier onboarding slot, never a fee credit or cash (Plan 02 §14.3-1).
 *
 * The score is computed against the date the entry joined, so it never drifts on its own;
 * it changes only when a referred maker joins.
 */
const AUDIENCE_POINTS: Record<string, number> = {
  lt_1k: 1,
  '1k-10k': 3,
  '10k-50k': 5,
  '50k-250k': 5,
  gt_250k: 4,
};

/** Launch categories (joint decision D8): pilot food first, then apparel; beta home; personal care later. */
export const CATEGORY_FIT: Record<(typeof WAITLIST_CATEGORY_HINTS)[number], number> = {
  'packaged-food': 5,
  'fashion-apparel': 3,
  'home-lifestyle': 2,
  'personal-care': 1,
  other: 0,
};

export const REFERRAL_BONUS_PER_MAKER = 10;
export const REFERRAL_BONUS_MAX_MAKERS = 3;

export interface WaitlistScoreInput {
  audienceSizeBucket?: string | null;
  plannedMonth?: string | null;
  categoryHint?: string | null;
  brand?: string | null;
  instagramHandle?: string | null;
  /** Other makers who joined with this entry's share code. */
  referredCount: number;
  joinedAt: Date;
}

/** Months from the join month to the planned batch month (negative when already past). */
export function monthsUntil(plannedMonth: string, from: Date): number | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(plannedMonth);
  if (!match) return null;
  const planned = Number(match[1]) * 12 + Number(match[2]) - 1;
  const current = from.getUTCFullYear() * 12 + from.getUTCMonth();
  return planned - current;
}

export function readinessPoints(plannedMonth: string | null | undefined, joinedAt: Date): number {
  if (!plannedMonth) return 1;
  const months = monthsUntil(plannedMonth, joinedAt);
  if (months === null) return 1;
  if (months < 0) return 3;
  if (months <= 1) return 5;
  if (months <= 3) return 4;
  if (months <= 6) return 2;
  return 1;
}

export function categoryPoints(categoryHint: string | null | undefined): number {
  if (!categoryHint) return 0;
  return CATEGORY_FIT[categoryHint as keyof typeof CATEGORY_FIT] ?? 0;
}

export function audiencePoints(bucket: string | null | undefined): number {
  return (bucket && AUDIENCE_POINTS[bucket]) || 1;
}

export function scoreWaitlistEntry(input: WaitlistScoreInput): number {
  const base = audiencePoints(input.audienceSizeBucket) * readinessPoints(input.plannedMonth, input.joinedAt) * categoryPoints(input.categoryHint);
  const profile = (input.brand ? 1 : 0) + (input.instagramHandle ? 1 : 0);
  const referrals = Math.min(Math.max(input.referredCount, 0), REFERRAL_BONUS_MAX_MAKERS) * REFERRAL_BONUS_PER_MAKER;
  return base + profile + referrals;
}
