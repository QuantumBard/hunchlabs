import type { BatchTermsVersionDto } from '@hunchlabs/contracts';

import { formatDateTime, formatMoney } from '../format';

export interface TermsDiffRow {
  field: string;
  label: string;
  current: string;
  proposed: string;
  changed: boolean;
}

type Formatter = (terms: BatchTermsVersionDto) => string;

const pct = (bps: number) => `${(bps / 100).toFixed(2)} %`;

/** Buyer-facing terms a reviewer compares (Plan 02 §12.2 batch terms queue). "Batch goal" is the public name. */
const FIELDS: ReadonlyArray<readonly [keyof BatchTermsVersionDto | string, string, Formatter]> = [
  ['targetCapitalMinor', 'Batch goal', (t) => formatMoney(t.targetCapitalMinor)],
  ['moqUnits', 'MOQ (units)', (t) => String(t.moqUnits)],
  ['maxUnits', 'Maximum units', (t) => String(t.maxUnits)],
  ['maxUnitsPerBuyer', 'Units per buyer', (t) => String(t.maxUnitsPerBuyer)],
  ['opensAt', 'Opens', (t) => formatDateTime(t.opensAt)],
  ['cutoffAt', 'Pre-order cutoff', (t) => formatDateTime(t.cutoffAt)],
  ['estProductionStartAt', 'Production starts', (t) => formatDateTime(t.estProductionStartAt)],
  ['estDispatchFrom', 'Dispatch from', (t) => formatDateTime(t.estDispatchFrom)],
  ['estDispatchBy', 'Dispatch by', (t) => formatDateTime(t.estDispatchBy)],
  ['dispatchDeadlineAt', 'Refund if not dispatched by', (t) => formatDateTime(t.dispatchDeadlineAt)],
  ['refundPolicyCode', 'Refund policy', (t) => t.refundPolicyCode],
  ['returnPolicyCode', 'Return policy', (t) => `${t.returnPolicyCode} (${t.returnWindowDays} days)`],
  ['commissionBps', 'Commission', (t) => pct(t.commissionBps)],
  ['releasePolicy', 'Release policy', (t) => JSON.stringify(t.releasePolicy)],
  ['buyerTermsDocVersion', 'Buyer terms document', (t) => t.buyerTermsDocVersion],
  ['tiers', 'Tiers', (t) => t.tiers.map((tier) => `${tier.code}: ${formatMoney(tier.priceMinor)}`).join(', ') || '—'],
  ['zones', 'Delivery zones', (t) => t.zones.map((zone) => zone.code).join(', ') || '—'],
];

/** Field-by-field comparison of the published terms with the version under review. */
export function termsDiff(current: BatchTermsVersionDto | null, proposed: BatchTermsVersionDto): TermsDiffRow[] {
  return FIELDS.map(([field, label, format]) => {
    const proposedText = format(proposed);
    const currentText = current ? format(current) : '— (first version)';
    return { field: String(field), label, current: currentText, proposed: proposedText, changed: current !== null && currentText !== proposedText };
  });
}
