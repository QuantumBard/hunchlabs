import { DomainError } from './errors.js';
import { applyBps, type RoundingMode, splitInclusiveTax } from './money.js';
import { type ReleasePolicy, splitIntoTranches } from './release-policy.js';
import type { GstRegistrationMode } from './vocabulary.js';

/**
 * Seller net proceeds (Plan 02 §6.5–§6.6a). Every rate is integer bps and every rounding is
 * explicit (HALF_UP per line item, matching the §6.6 worked example to the paisa).
 */
export interface FeeSchedule {
  /** All-in success fee on GST-inclusive gross (D-3): 600 = 6 %. Founding Makers: 0. */
  successFeeBps: number;
  /** GST on the platform fee (service, forward charge): 1800 = 18 %. */
  gstOnFeeBps: number;
  /** TCS under CGST s.52 on the taxable value: 50 = 0.5 %. */
  tcsBps: number;
  /** Income-tax TDS (former s.194-O): 10 = 0.1 % (500 without PAN/Aadhaar). */
  tdsBps: number;
  /**
   * TDS base: `TAXABLE_VALUE` (ex-GST, as in the §6.6 example "if GST excluded") or `GROSS`.
   * **[CA]** to confirm; TAXABLE_VALUE is the default.
   */
  tdsBase: 'TAXABLE_VALUE' | 'GROSS';
  rounding: RoundingMode;
}

export const DEFAULT_FEE_SCHEDULE: FeeSchedule = Object.freeze({
  successFeeBps: 600,
  gstOnFeeBps: 1800,
  tcsBps: 50,
  tdsBps: 10,
  tdsBase: 'TAXABLE_VALUE',
  rounding: 'HALF_UP',
});

export interface FeeLine {
  /** GST-inclusive amount collected for goods at one GST rate (net of refunds/returns). */
  grossMinor: bigint;
  /** Goods GST rate snapshot (`PreorderItem.gstRateBps`), e.g. 500 = 5 %. */
  gstRateBps: number;
}

export interface NetProceedsInput {
  /** One line per GST rate (or per pre-order item); amounts must be ≥ 0. */
  lines: readonly FeeLine[];
  gstMode: GstRegistrationMode;
  schedule?: FeeSchedule;
  /** TDS exemption (resident individual/HUF ≤ ₹5 lakh with PAN/Aadhaar). */
  tdsExempt?: boolean;
}

export interface NetProceeds {
  grossMinor: bigint;
  /** Ex-GST value of the supplies (= gross for composition / unregistered sellers). */
  taxableValueMinor: bigint;
  /** GST on goods contained in gross (the seller's liability, not deducted by HunchLabs). */
  goodsTaxMinor: bigint;
  successFeeMinor: bigint;
  gstOnFeeMinor: bigint;
  tcsMinor: bigint;
  tdsMinor: bigint;
  /** successFee + gstOnFee + tcs + tds. */
  totalDeductionsMinor: bigint;
  /** gross − totalDeductions. */
  netToSellerMinor: bigint;
}

/**
 * Interpretations:
 * - Composition and unregistered-enrolled sellers issue a bill of supply and charge no GST to
 *   the buyer, so the goods GST rate is treated as 0 and taxable value = gross **[CA]**.
 * - TCS is not collected from UNREGISTERED_ENROLLED sellers (Notification 37/2023) but is from
 *   COMPOSITION sellers (Notification 36/2023).
 * - The success fee is computed on aggregate gross (one PlatformInvoice per batch); taxable value
 *   is extracted per line and summed.
 */
export function computeNetProceeds(input: NetProceedsInput): NetProceeds {
  const schedule = input.schedule ?? DEFAULT_FEE_SCHEDULE;
  const mode = schedule.rounding;
  let grossMinor = 0n;
  let taxableValueMinor = 0n;
  for (const line of input.lines) {
    if (line.grossMinor < 0n) {
      throw new DomainError('INVALID_MONEY_AMOUNT', 'Fee lines must not be negative.');
    }
    const rate = input.gstMode === 'REGULAR' ? line.gstRateBps : 0;
    const split = splitInclusiveTax(line.grossMinor, rate, mode);
    grossMinor += line.grossMinor;
    taxableValueMinor += split.taxableMinor;
  }
  const successFeeMinor = applyBps(grossMinor, schedule.successFeeBps, mode);
  const gstOnFeeMinor = applyBps(successFeeMinor, schedule.gstOnFeeBps, mode);
  const tcsMinor =
    input.gstMode === 'UNREGISTERED_ENROLLED' ? 0n : applyBps(taxableValueMinor, schedule.tcsBps, mode);
  const tdsBaseMinor = schedule.tdsBase === 'GROSS' ? grossMinor : taxableValueMinor;
  const tdsMinor = input.tdsExempt ? 0n : applyBps(tdsBaseMinor, schedule.tdsBps, mode);
  const totalDeductionsMinor = successFeeMinor + gstOnFeeMinor + tcsMinor + tdsMinor;
  return {
    grossMinor,
    taxableValueMinor,
    goodsTaxMinor: grossMinor - taxableValueMinor,
    successFeeMinor,
    gstOnFeeMinor,
    tcsMinor,
    tdsMinor,
    totalDeductionsMinor,
    netToSellerMinor: grossMinor - totalDeductionsMinor,
  };
}

export interface TrancheAmounts {
  /** Share of gross held for this tranche. */
  grossMinor: bigint;
  /** Fees and withholdings taken from this tranche. */
  deductionsMinor: bigint;
  /** grossMinor − deductionsMinor. */
  netMinor: bigint;
}

export interface TrancheBreakdown {
  advance: TrancheAmounts;
  dispatch: TrancheAmounts;
  holdback: TrancheAmounts;
  /** Equals `proceeds.netToSellerMinor`. */
  totalNetMinor: bigint;
}

/**
 * Splits gross into Tranches A/B/C by the release policy (largest remainder, sum preserved)
 * and applies §6.4 rule 5: no deductions from Tranche A; all fees and withholdings come out of
 * Tranche B. Interpretations:
 * - `supplierPoAmountMinor`: Tranche A is capped at the PO (rule 1); the unreleased remainder
 *   moves to Tranche B (released at dispatch).
 * - `tdsFromAdvance`: the **[CA]** exception where TDS falls due at the first credit; then TDS is
 *   deducted from A instead of B.
 * - If deductions exceed Tranche B (only possible with a hand-edited policy), the excess is taken
 *   from Tranche C; if that is not enough either, `DEDUCTIONS_EXCEED_RELEASABLE` is thrown.
 */
export function computeTrancheBreakdown(input: {
  proceeds: NetProceeds;
  policy: ReleasePolicy;
  supplierPoAmountMinor?: bigint;
  tdsFromAdvance?: boolean;
}): TrancheBreakdown {
  const { proceeds, policy } = input;
  const split = splitIntoTranches(proceeds.grossMinor, policy);
  let advanceGross = split.advanceMinor;
  let dispatchGross = split.dispatchMinor;
  const holdbackGross = split.holdbackMinor;

  if (input.supplierPoAmountMinor !== undefined) {
    if (input.supplierPoAmountMinor < 0n) {
      throw new DomainError('INVALID_MONEY_AMOUNT', 'PO amount must not be negative.');
    }
    if (advanceGross > input.supplierPoAmountMinor) {
      dispatchGross += advanceGross - input.supplierPoAmountMinor;
      advanceGross = input.supplierPoAmountMinor;
    }
  }

  let advanceDeductions = 0n;
  let remaining = proceeds.totalDeductionsMinor;
  if (input.tdsFromAdvance && proceeds.tdsMinor > 0n) {
    if (proceeds.tdsMinor > advanceGross) {
      throw new DomainError('DEDUCTIONS_EXCEED_RELEASABLE', 'TDS exceeds Tranche A.');
    }
    advanceDeductions = proceeds.tdsMinor;
    remaining -= proceeds.tdsMinor;
  }
  const dispatchDeductions = remaining < dispatchGross ? remaining : dispatchGross;
  remaining -= dispatchDeductions;
  if (remaining > holdbackGross) {
    throw new DomainError(
      'DEDUCTIONS_EXCEED_RELEASABLE',
      'Fees and withholdings exceed the amount releasable after Tranche A.',
    );
  }
  const holdbackDeductions = remaining;

  const tranche = (grossMinor: bigint, deductionsMinor: bigint): TrancheAmounts => ({
    grossMinor,
    deductionsMinor,
    netMinor: grossMinor - deductionsMinor,
  });
  const advance = tranche(advanceGross, advanceDeductions);
  const dispatch = tranche(dispatchGross, dispatchDeductions);
  const holdback = tranche(holdbackGross, holdbackDeductions);
  return {
    advance,
    dispatch,
    holdback,
    totalNetMinor: advance.netMinor + dispatch.netMinor + holdback.netMinor,
  };
}
