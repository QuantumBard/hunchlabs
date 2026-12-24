import type { BatchStatus, PublicBatchDto } from '@hunchlabs/contracts';
import { formatInr } from '@hunchlabs/ui';

/** Buyer-facing phase of a batch (drives the CTA and banner on public pages). */
export type BatchPhase =
  | 'upcoming'
  | 'open'
  | 'paused'
  | 'goal_met'
  | 'not_met'
  | 'in_production'
  | 'shipping'
  | 'delivered'
  | 'cancelled'
  | 'unavailable';

export function batchPhase(status: BatchStatus): BatchPhase {
  switch (status) {
    case 'SCHEDULED':
    case 'APPROVED':
      return 'upcoming';
    case 'LIVE':
    case 'CLOSING':
      return 'open';
    case 'PAUSED':
      return 'paused';
    case 'COLLECTING':
    case 'FUNDED':
      return 'goal_met';
    case 'FAILED':
    case 'REFUNDING':
    case 'REFUNDED':
      return 'not_met';
    case 'IN_PRODUCTION':
      return 'in_production';
    case 'DISPATCHING':
    case 'DISPATCHED':
      return 'shipping';
    case 'DELIVERED':
    case 'SETTLED':
      return 'delivered';
    case 'CANCELLED':
      return 'cancelled';
    default:
      return 'unavailable';
  }
}

export const BATCH_PHASE_LABELS: Readonly<Record<BatchPhase, string>> = {
  upcoming: 'Opening soon',
  open: 'Taking pre-orders',
  paused: 'Paused',
  goal_met: 'Goal met · batch confirmed',
  not_met: 'Goal not met · refunds issued',
  in_production: 'Being made',
  shipping: 'Shipping',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  unavailable: 'Not available',
};

/**
 * Badge text for a batch. CLOSING shares the open phase (payments already started can still
 * finish) but takes no new pre-orders, and neither does a LIVE batch past its deadline before the
 * close job runs; pass `accepting` from `isAcceptingPreorders` where the full batch is at hand.
 */
export function batchStatusLabel(status: BatchStatus, options: { accepting?: boolean; soldOut?: boolean } = {}): string {
  const phase = batchPhase(status);
  if (phase !== 'open') return BATCH_PHASE_LABELS[phase];
  if (options.soldOut) return 'Sold out';
  if (status === 'CLOSING' || options.accepting === false) return 'Pre-orders closed';
  return BATCH_PHASE_LABELS.open;
}

/** The real deadline for pre-orders: an early close moves it forward, never a synthetic timer. */
export function preorderDeadline(batch: Pick<PublicBatchDto, 'closeAt' | 'cutoffAt'>): string {
  return batch.closeAt ?? batch.cutoffAt;
}

/** True when a buyer can start checkout now. */
export function isAcceptingPreorders(
  batch: Pick<PublicBatchDto, 'status' | 'closeAt' | 'cutoffAt' | 'opensAt' | 'tiers'>,
  now: number = Date.now(),
): boolean {
  if (batchPhase(batch.status) !== 'open') return false;
  if (Date.parse(batch.opensAt) > now) return false;
  if (Date.parse(preorderDeadline(batch)) <= now) return false;
  return batch.tiers.some((tier) => !tier.soldOut);
}

/** Short text for OG cards and share previews; null while progress is not public. */
export function progressSummaryText(batch: Pick<PublicBatchDto, 'progress' | 'targetCapitalMinor'>): string | null {
  if (!batch.progress) return null;
  const buyers = batch.progress.buyerCount;
  return `${formatInr(batch.progress.committedCapitalMinor, { paise: 'never' })} of ${formatInr(batch.targetCapitalMinor, {
    paise: 'never',
  })} goal · ${buyers.toLocaleString('en-IN')} ${buyers === 1 ? 'buyer' : 'buyers'}`;
}

/** Lowest tier price, preferring tiers that are not sold out. */
export function fromPriceMinor(batch: Pick<PublicBatchDto, 'tiers' | 'minPriceMinor'>): number {
  const open = batch.tiers.filter((tier) => !tier.soldOut);
  if (open.length === 0) return batch.minPriceMinor;
  return open.reduce((min, tier) => Math.min(min, tier.priceMinor), Number.POSITIVE_INFINITY);
}
