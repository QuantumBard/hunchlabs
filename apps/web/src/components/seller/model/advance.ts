import type { AdvanceAvailabilityDto } from '@hunchlabs/contracts';
import { planAdvanceRelease } from '@hunchlabs/domain';

export interface AdvancePreview {
  /** What this request releases now: whole pre-order shares within min(requested, shares, PO). */
  releaseMinor: number;
  /** The most any request can release now with this PO; asking for it releases exactly this. */
  bestMinor: number;
  /** The smallest single share (an advance below it releases nothing); null when none is held. */
  smallestShareMinor: number | null;
}

/**
 * Production advance preview (Plan 02 §6.4 rule 1), with the server's own rule: Route releases
 * whole transfers, so an advance is paid in whole pre-order shares. Amounts are paise, ≥ 0.
 */
export function previewAdvance(availability: Pick<AdvanceAvailabilityDto, 'shareAmountsMinor'>, requestedMinor: number, poAmountMinor: number): AdvancePreview {
  const shares = availability.shareAmountsMinor.map((amount) => ({ amountMinor: BigInt(amount) }));
  const supplierPoAmountMinor = BigInt(Math.max(0, poAmountMinor));
  const plan = planAdvanceRelease({ shares, requestedMinor: BigInt(Math.max(0, requestedMinor)), supplierPoAmountMinor });
  const best = planAdvanceRelease({ shares, requestedMinor: plan.capMinor, supplierPoAmountMinor });
  return {
    releaseMinor: Number(plan.releaseMinor),
    bestMinor: Number(best.releaseMinor),
    smallestShareMinor: availability.shareAmountsMinor.length > 0 ? Math.min(...availability.shareAmountsMinor) : null,
  };
}
