import { PROGRESS_PUBLIC_THRESHOLD, type PublicBatchProgress } from '@hunchlabs/contracts';

/**
 * Progress visibility (Plan 03 D11, Plan 02 §14.3-3/4). The API is the source of truth: public
 * payloads carry `progress: null` until 10% of the goal or 10 buyers, and the block is never hidden
 * again once shown. These helpers exist so every surface (batch page, OG image, cards) applies the
 * same rule and never fabricates or back-fills numbers.
 */
export function isProgressVisible(progress: PublicBatchProgress | null | undefined): progress is PublicBatchProgress {
  return progress !== null && progress !== undefined;
}

/**
 * Seller-side check: would buyers see progress? Sticky once `progressPublicAt` is set; otherwise the
 * D11 threshold on committed capital and confirmed buyers.
 */
export function wouldProgressBePublic(input: {
  progressPublicAt: string | null;
  pctBps: number;
  confirmedPreorderCount: number;
}): boolean {
  if (input.progressPublicAt) return true;
  return input.pctBps >= PROGRESS_PUBLIC_THRESHOLD.minPctBps || input.confirmedPreorderCount >= PROGRESS_PUBLIC_THRESHOLD.minBuyers;
}

/** "Updated 12 min ago" style stamp for the server counter (Plan 03 §3.3 #5). */
export function updatedAgoLabel(updatedAtIso: string, now: number = Date.now()): string {
  const ms = Date.parse(updatedAtIso);
  if (!Number.isFinite(ms)) return '';
  const minutes = Math.max(0, Math.floor((now - ms) / 60_000));
  if (minutes < 1) return 'Updated just now';
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days} ${days === 1 ? 'day' : 'days'} ago`;
}
