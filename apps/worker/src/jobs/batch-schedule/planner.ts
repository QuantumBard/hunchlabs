import { BATCH_PROGRESS_MILESTONES } from '@hunchlabs/contracts';

/** `batch.cutoff_approaching` goes out at T-48h and again at T-6h (Plan 02 §11.7 `cutoff-reminder`). */
export const CUTOFF_REMINDER_HOURS = [48, 6] as const;
export type ProgressMilestone = (typeof BATCH_PROGRESS_MILESTONES)[number];

const HOUR_MS = 3_600_000;

/**
 * How many cutoff reminders should exist by `now` for this cutoff: 0 before T-48h, 1 from
 * T-48h, 2 from T-6h, and 0 once the cutoff has passed (no late reminders).
 */
export function cutoffRemindersDue(cutoffAt: Date, now: Date): number {
  const remainingMs = cutoffAt.getTime() - now.getTime();
  if (remainingMs <= 0) return 0;
  return CUTOFF_REMINDER_HOURS.filter((hours) => remainingMs <= hours * HOUR_MS).length;
}

/** Integer percent of the goal, rounded down (never overstated); may exceed 100. */
export function percentOfTarget(committedCapitalMinor: bigint, targetCapitalMinor: bigint): number {
  if (targetCapitalMinor <= 0n) return 0;
  return Number((committedCapitalMinor * 100n) / targetCapitalMinor);
}

/**
 * The milestone to announce now: the highest one crossed that is above every milestone
 * already announced, so a jump from 0 % to 60 % sends one "50 %" event, not two.
 */
export function nextMilestone(
  committedCapitalMinor: bigint,
  targetCapitalMinor: bigint,
  highestAnnounced: number | null,
): ProgressMilestone | null {
  const pct = percentOfTarget(committedCapitalMinor, targetCapitalMinor);
  const crossed = BATCH_PROGRESS_MILESTONES.filter((milestone) => milestone <= pct && milestone > (highestAnnounced ?? 0));
  return crossed.length > 0 ? crossed[crossed.length - 1]! : null;
}
