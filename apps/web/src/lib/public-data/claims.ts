/**
 * Buyer- and seller-facing claim sentences, rendered from a batch's own terms (Plan 03 §3.3 and
 * §3.6, Plan 02 §6.4 and D-11). Never hard-code these numbers in a page: every percentage and
 * amount comes from the batch's `releasePolicy`, goal and dates, so a terms change needs no copy
 * edit. Banned in all copy: "assured", "guaranteed", "escrow" (unqualified), investment language.
 */
import type { BatchPaymentMode, ReleasePolicy } from '@hunchlabs/contracts';
import { formatBpsPercent, formatInr } from '@hunchlabs/ui';
import { formatCutoff, formatIstDate } from './format';

type Policy = Pick<ReleasePolicy, 'advanceBps' | 'dispatchBps' | 'holdbackBps' | 'buyerProtectionCapMinor'>;

function pct(bps: number): string {
  return formatBpsPercent(bps);
}

/** HALF_UP share of an amount in integer paise, without floats. */
export function bpsShareMinor(amountMinor: number, bps: number): number {
  if (!Number.isSafeInteger(amountMinor) || !Number.isSafeInteger(bps)) return 0;
  const product = BigInt(amountMinor) * BigInt(bps);
  const quotient = product / 10_000n;
  const remainder = product % 10_000n;
  return Number(remainder * 2n >= 10_000n ? quotient + 1n : quotient);
}

/** `{releaseSentence}` for buyers (Plan 03 §3.6 variants: default, no-holdback, 0% advance). */
export function buyerReleaseSentence(policy: Policy): string {
  if (policy.advanceBps <= 0) return 'The maker is paid only when your order ships.';
  const draw = `When the goal is met, the maker can draw up to ${pct(policy.advanceBps)} to pay their supplier against a verified order.`;
  const rest =
    policy.holdbackBps > 0
      ? `The rest is released only when your order ships (${pct(policy.dispatchBps)}) and after delivery (${pct(policy.holdbackBps)}).`
      : 'The rest is released only when your order ships.';
  const protection =
    policy.buyerProtectionCapMinor > 0
      ? `If the maker doesn't ship, you get a full refund: the held amount plus HunchLabs Buyer Protection for the rest (up to ${formatInr(policy.buyerProtectionCapMinor, { paise: 'never' })} per pre-order).`
      : "If the maker doesn't ship, we refund the amount still held.";
  return `${draw} ${rest} ${protection}`;
}

/** `{releaseSentence}` for the maker, with the illustrative advance at the batch goal. */
export function sellerReleaseSentence(policy: Policy, targetCapitalMinor: number): string {
  if (policy.advanceBps <= 0) {
    return policy.holdbackBps > 0
      ? `You're paid when you ship: ${pct(policy.dispatchBps)} at handover and ${pct(policy.holdbackBps)} after the delivery window.`
      : `You're paid when you ship: ${pct(policy.dispatchBps)} at handover.`;
  }
  const advanceAmount = formatInr(bpsShareMinor(targetCapitalMinor, policy.advanceBps), { paise: 'never' });
  const draw = `When your goal is met you can draw up to ${pct(policy.advanceBps)} (${advanceAmount}) to pay your supplier against a verified order.`;
  const rest =
    policy.holdbackBps > 0
      ? `${pct(policy.dispatchBps)} comes when you ship, and the last ${pct(policy.holdbackBps)} after delivery.`
      : `${pct(policy.dispatchBps)} comes when you ship.`;
  return `${draw} ${rest}`;
}

/**
 * `{holdSentence}` (Plan 03 §3.3 #2). Held-payment paths name the regulated partner; seller-collected
 * reservations (`RESERVE_THEN_PAY`) make no hold or Buyer Protection claim.
 */
export function holdSentence(policy: Policy, paymentMode: BatchPaymentMode = 'HELD_UPFRONT', makerName = 'the maker'): string {
  if (paymentMode === 'RESERVE_THEN_PAY') {
    return `Reserve now and pay later: if reservations reach the goal, you'll get a link to pay ${makerName} directly. HunchLabs doesn't hold this payment, and Buyer Protection doesn't apply.`;
  }
  return `Your payment is held by our RBI-regulated payment partner. ${buyerReleaseSentence(policy)}`;
}

/** The joint refund promise, verbatim (Plan 02 D-11). `deadline` = `closeAt ?? cutoffAt`. */
export function refundSentence(deadline: string): string {
  return `If the batch goal isn't met by ${formatCutoff(deadline)}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days.`;
}

/** The rule (Plan 03 §3.3 #1). */
export function batchRuleSentence(targetCapitalMinor: number, deadline: string): string {
  return `This batch is made only if pre-orders reach the ${formatInr(targetCapitalMinor, { paise: 'never' })} goal by ${formatCutoff(deadline)}.`;
}

/** When it ships (Plan 03 §3.3 #4, Plan 02 D-8). */
export function dispatchSentence(input: { estDispatchFrom: string; estDispatchBy: string; dispatchDeadlineAt: string }): string {
  return `Ships together between ${formatIstDate(input.estDispatchFrom)} and ${formatIstDate(input.estDispatchBy)}. If it hasn't shipped by ${formatIstDate(input.dispatchDeadlineAt)}, you get a full refund.`;
}

/** Seller-side only, never on marketing pages (Plan 03 §3.6). */
export function sellerCapSentence(maxBatchTargetMinor: number): string {
  return `Your current limit is ${formatInr(maxBatchTargetMinor, { paise: 'never' })} per batch.`;
}

/**
 * "about N packs" helper (Plan 03 §3.3 #1): only when every tier has the same price per base
 * unit, because funding is decided on capital, not units. Returns null otherwise.
 */
export function aboutUnitsLabel(
  tiers: ReadonlyArray<{ priceMinor: number; unitsPerItem: number }>,
  targetCapitalMinor: number,
  unitNoun = 'units',
): string | null {
  const first = tiers[0];
  if (!first || first.unitsPerItem <= 0 || first.priceMinor <= 0) return null;
  const samePerUnit = tiers.every((tier) => tier.priceMinor * first.unitsPerItem === first.priceMinor * tier.unitsPerItem);
  if (!samePerUnit) return null;
  // units = goal / (price / unitsPerItem), rounded up to whole units.
  const units = Math.ceil((targetCapitalMinor * first.unitsPerItem) / first.priceMinor);
  return `about ${units.toLocaleString('en-IN')} ${unitNoun}`;
}

/** Return-policy summaries for the policy codes bound into the batch terms (Plan 02 §4.3, D-12). */
export const RETURN_POLICY_SUMMARIES: Readonly<Record<string, string>> = {
  FOOD_DAMAGE_ONLY_48H: 'Returns only for damaged or wrong items, reported within 48 hours of delivery with photos.',
  APPAREL_DEFECT_7D: 'Returns for defects or a wrong size (as labelled), reported within 7 days of delivery.',
  APPAREL_RETURN_14D: 'Returns accepted within 14 days of delivery.',
  HOME_DAMAGE_48H: 'Returns only for damaged items, reported within 48 hours of delivery with photos.',
  HOME_RETURN_7D: 'Returns accepted within 7 days of delivery.',
};

export function returnPolicySummary(code: string): string {
  return RETURN_POLICY_SUMMARIES[code] ?? 'Returns follow the policy in the batch terms.';
}
