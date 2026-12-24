/**
 * Buckets used instead of raw amounts and counts (Plan 03 §9.2). Amount buckets are in rupees.
 */
export const AMOUNT_BUCKETS = ['<5k', '5k-25k', '25k-1L', '1L-3L', '>3L'] as const;
export const UNITS_BUCKETS = ['<50', '50-200', '200-500', '>500'] as const;
/** Same values as `audienceSizeBucketSchema` in `@hunchlabs/contracts` (the waitlist form). */
export const AUDIENCE_SIZE_BUCKETS = ['lt_1k', '1k-10k', '10k-50k', '50k-250k', 'gt_250k'] as const;
export const COUNT_BUCKETS = ['0', '1-9', '10-49', '50-199', '200+'] as const;
export const PCT_BUCKETS = ['<25', '25-49', '50-74', '75-99', '100+'] as const;
export const SHARE_BUCKETS = ['0', '<10', '10-24', '25-49', '50+'] as const;
export const HOURS_BUCKETS = ['<1', '1-6', '6-24', '>24'] as const;
export const DAYS_BUCKETS = ['<3', '3-7', '8-15', '>15'] as const;
export const DAYS_LATE_BUCKETS = ['on_time', '1-3', '4-7', '>7'] as const;

export type AmountBucket = (typeof AMOUNT_BUCKETS)[number];
export type UnitsBucket = (typeof UNITS_BUCKETS)[number];
export type AudienceSizeBucket = (typeof AUDIENCE_SIZE_BUCKETS)[number];
export type CountBucket = (typeof COUNT_BUCKETS)[number];
export type PctBucket = (typeof PCT_BUCKETS)[number];
export type ShareBucket = (typeof SHARE_BUCKETS)[number];
export type HoursBucket = (typeof HOURS_BUCKETS)[number];
export type DaysBucket = (typeof DAYS_BUCKETS)[number];
export type DaysLateBucket = (typeof DAYS_LATE_BUCKETS)[number];

const PAISE_PER_RUPEE = 100n;

/** Amount (paise, as bigint or number) → bucket. */
export function amountBucket(amountMinor: bigint | number): AmountBucket {
  const rupees = BigInt(amountMinor) / PAISE_PER_RUPEE;
  if (rupees < 5_000n) return '<5k';
  if (rupees < 25_000n) return '5k-25k';
  if (rupees < 100_000n) return '25k-1L';
  if (rupees < 300_000n) return '1L-3L';
  return '>3L';
}

export function unitsBucket(units: number): UnitsBucket {
  if (units < 50) return '<50';
  if (units <= 200) return '50-200';
  if (units <= 500) return '200-500';
  return '>500';
}

export function countBucket(count: number): CountBucket {
  if (count <= 0) return '0';
  if (count < 10) return '1-9';
  if (count < 50) return '10-49';
  if (count < 200) return '50-199';
  return '200+';
}

/** Percentage in basis points (10000 = 100 %) → bucket. */
export function pctBucket(bps: number): PctBucket {
  if (bps < 2_500) return '<25';
  if (bps < 5_000) return '25-49';
  if (bps < 7_500) return '50-74';
  if (bps < 10_000) return '75-99';
  return '100+';
}

/** Share in basis points → bucket. */
export function shareBucket(bps: number): ShareBucket {
  if (bps <= 0) return '0';
  if (bps < 1_000) return '<10';
  if (bps < 2_500) return '10-24';
  if (bps < 5_000) return '25-49';
  return '50+';
}

export function hoursBucket(hours: number): HoursBucket {
  if (hours < 1) return '<1';
  if (hours <= 6) return '1-6';
  if (hours <= 24) return '6-24';
  return '>24';
}

export function daysBucket(days: number): DaysBucket {
  if (days < 3) return '<3';
  if (days <= 7) return '3-7';
  if (days <= 15) return '8-15';
  return '>15';
}

export function daysLateBucket(daysLate: number): DaysLateBucket {
  if (daysLate <= 0) return 'on_time';
  if (daysLate <= 3) return '1-3';
  if (daysLate <= 7) return '4-7';
  return '>7';
}
