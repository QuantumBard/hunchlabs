import type { $Enums } from '@hunchlabs/database';

/**
 * Double-entry journals (Plan 02 §6.3, §9.2, I-1). Pure builders: every function returns a
 * balanced {@link JournalSpec} (Σ entries = 0, ≥ 2 entries, no zero lines) with a deterministic
 * idempotency key, so posting the same business event twice is a no-op.
 *
 * Sign convention: + debit / − credit. Account meaning:
 * - PROVIDER_CLEARING (asset): buyer money held at the payment aggregator for a batch.
 * - BUYER_LIABILITY (liability): what HunchLabs owes buyers until supply or refund.
 * - SELLER_PAYABLE (liability): earned by the seller, cleared when the hold is released.
 * - PLATFORM_CASH (asset): HunchLabs' own PA balance / bank (fees, statutory collections, losses).
 * - PLATFORM_FEE_REVENUE, GST_OUTPUT_ON_FEE, TCS_PAYABLE, TDS_PAYABLE: credited at dispatch.
 * - BUYER_PROTECTION_RESERVE: appropriated from platform revenue (D-5), never from buyer money.
 *
 * I-2 identity per batch: balance(PROVIDER_CLEARING) = −(BUYER_LIABILITY + SELLER_ON_HOLD + SELLER_PAYABLE).
 */
export type LedgerAccount = $Enums.LedgerAccount;
export type LedgerJournalType = $Enums.LedgerJournalType;

export interface JournalEntrySpec {
  account: LedgerAccount;
  /** Signed paise: + debit / − credit. Never zero. */
  amountMinor: bigint;
  preorderId?: string | null;
  batchId?: string | null;
  organisationId?: string | null;
}

export interface JournalSpec {
  type: LedgerJournalType;
  idempotencyKey: string;
  referenceType: string;
  referenceId: string;
  batchId: string | null;
  organisationId: string | null;
  occurredAt: Date;
  memo?: string;
  currency?: string;
  entries: JournalEntrySpec[];
}

export class UnbalancedJournalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnbalancedJournalError';
  }
}

/** Throws unless the journal is postable (mirrors the HL002 trigger plus the non-zero CHECK). */
export function assertBalanced(spec: JournalSpec): void {
  if (spec.entries.length < 2) throw new UnbalancedJournalError(`${spec.idempotencyKey}: a journal needs at least two entries`);
  let sum = 0n;
  for (const entry of spec.entries) {
    if (entry.amountMinor === 0n) throw new UnbalancedJournalError(`${spec.idempotencyKey}: zero-amount entry on ${entry.account}`);
    sum += entry.amountMinor;
  }
  if (sum !== 0n) throw new UnbalancedJournalError(`${spec.idempotencyKey}: entries sum to ${sum}, not 0`);
}

/** Σ of debits (positive entries) — the journal's "size". */
export function journalTotal(spec: JournalSpec): bigint {
  return spec.entries.reduce((acc, e) => (e.amountMinor > 0n ? acc + e.amountMinor : acc), 0n);
}

interface Scope {
  batchId: string;
  organisationId: string;
  preorderId?: string | null;
}

function lines(scope: Scope, pairs: Array<[LedgerAccount, bigint]>): JournalEntrySpec[] {
  return pairs
    .filter(([, amount]) => amount !== 0n)
    .map(([account, amountMinor]) => ({
      account,
      amountMinor,
      batchId: scope.batchId,
      organisationId: scope.organisationId,
      preorderId: scope.preorderId ?? null,
    }));
}

function positive(label: string, amount: bigint): void {
  if (amount <= 0n) throw new UnbalancedJournalError(`${label} must be greater than zero (got ${amount})`);
}

function nonNegative(label: string, amount: bigint): void {
  if (amount < 0n) throw new UnbalancedJournalError(`${label} must not be negative (got ${amount})`);
}

function finish(spec: JournalSpec): JournalSpec {
  assertBalanced(spec);
  return spec;
}

/** `PAYMENT_CAPTURED`: Dr PROVIDER_CLEARING / Cr BUYER_LIABILITY (whole pre-order total). */
export function captureJournal(input: Scope & { paymentId: string; amountMinor: bigint; occurredAt: Date }): JournalSpec {
  positive('Captured amount', input.amountMinor);
  return finish({
    type: 'PAYMENT_CAPTURED',
    idempotencyKey: `capture:${input.paymentId}`,
    referenceType: 'Payment',
    referenceId: input.paymentId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
    memo: 'Payment captured and held at the payment aggregator',
    entries: lines(input, [
      ['PROVIDER_CLEARING', input.amountMinor],
      ['BUYER_LIABILITY', -input.amountMinor],
    ]),
  });
}

/**
 * `REFUND_PROCESSED`: Dr BUYER_LIABILITY / Cr PROVIDER_CLEARING for the part still held for the
 * buyer. If part of the pre-order was already released to the seller (Tranche A), that share is
 * refunded from HunchLabs' own balance and charged to the Buyer Protection reserve:
 * Dr BUYER_PROTECTION_RESERVE / Cr PLATFORM_CASH (§6.4 exposure table, §7.4).
 */
export function refundJournal(
  input: Scope & { refundId: string; amountMinor: bigint; heldLiabilityMinor: bigint; occurredAt: Date; manual?: boolean },
): JournalSpec {
  positive('Refund amount', input.amountMinor);
  nonNegative('Held liability', input.heldLiabilityMinor);
  const fromHeld = input.amountMinor < input.heldLiabilityMinor ? input.amountMinor : input.heldLiabilityMinor;
  const shortfall = input.amountMinor - fromHeld;
  return finish({
    type: 'REFUND_PROCESSED',
    idempotencyKey: `refund:${input.refundId}`,
    referenceType: 'Refund',
    referenceId: input.refundId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
    memo: input.manual ? 'Manual refund paid by Finance' : 'Refund to the original payment method',
    entries: lines(input, [
      ['BUYER_LIABILITY', fromHeld],
      ['PROVIDER_CLEARING', -fromHeld],
      ['BUYER_PROTECTION_RESERVE', shortfall],
      ['PLATFORM_CASH', -shortfall],
    ]),
  });
}

export interface TrancheDeductions {
  successFeeMinor: bigint;
  gstOnFeeMinor: bigint;
  tcsMinor: bigint;
  tdsMinor: bigint;
}

export const NO_DEDUCTIONS: TrancheDeductions = Object.freeze({ successFeeMinor: 0n, gstOnFeeMinor: 0n, tcsMinor: 0n, tdsMinor: 0n });

export function totalDeductions(d: TrancheDeductions): bigint {
  return d.successFeeMinor + d.gstOnFeeMinor + d.tcsMinor + d.tdsMinor;
}

/**
 * Release of one provider transfer (one pre-order's share of a tranche).
 *
 * Without deductions (Tranche A, Tranche C): one `PAYOUT_RELEASED` journal
 * Dr BUYER_LIABILITY / Cr SELLER_PAYABLE, Dr SELLER_PAYABLE / Cr PROVIDER_CLEARING.
 *
 * With deductions (Tranche B, §6.3 "Dispatch"):
 * - `REVENUE_RECOGNISED`: Dr BUYER_LIABILITY (gross) / Cr SELLER_PAYABLE (net), PLATFORM_FEE_REVENUE,
 *   GST_OUTPUT_ON_FEE, TCS_PAYABLE, TDS_PAYABLE;
 * - `REVERSAL` (the partial reversal of the on-hold transfer into HunchLabs' balance):
 *   Dr PLATFORM_CASH / Cr PROVIDER_CLEARING (Σ deductions);
 * - `PAYOUT_RELEASED`: Dr SELLER_PAYABLE / Cr PROVIDER_CLEARING (net).
 */
export function trancheReleaseJournals(
  input: Scope & {
    payoutId: string;
    transferRef: string;
    grossMinor: bigint;
    deductions?: TrancheDeductions;
    occurredAt: Date;
    tranche: 'A' | 'B' | 'C';
  },
): JournalSpec[] {
  positive('Released gross', input.grossMinor);
  const d = input.deductions ?? NO_DEDUCTIONS;
  for (const [label, value] of Object.entries(d)) nonNegative(label, value);
  const deductions = totalDeductions(d);
  const net = input.grossMinor - deductions;
  if (net < 0n) throw new UnbalancedJournalError('Deductions exceed the released gross');
  const base = {
    referenceType: 'Payout',
    referenceId: input.payoutId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
  };
  if (deductions === 0n) {
    return [
      finish({
        ...base,
        type: 'PAYOUT_RELEASED',
        idempotencyKey: `release:${input.payoutId}:${input.transferRef}`,
        memo: `Tranche ${input.tranche} released to the seller`,
        entries: lines(input, [
          ['BUYER_LIABILITY', input.grossMinor],
          ['SELLER_PAYABLE', -input.grossMinor],
          ['SELLER_PAYABLE', input.grossMinor],
          ['PROVIDER_CLEARING', -input.grossMinor],
        ]),
      }),
    ];
  }
  const journals: JournalSpec[] = [
    finish({
      ...base,
      type: 'REVENUE_RECOGNISED',
      idempotencyKey: `revenue:${input.payoutId}:${input.transferRef}`,
      memo: `Tranche ${input.tranche}: supply made, fees and withholdings recognised`,
      entries: lines(input, [
        ['BUYER_LIABILITY', input.grossMinor],
        ['SELLER_PAYABLE', -net],
        ['PLATFORM_FEE_REVENUE', -d.successFeeMinor],
        ['GST_OUTPUT_ON_FEE', -d.gstOnFeeMinor],
        ['TCS_PAYABLE', -d.tcsMinor],
        ['TDS_PAYABLE', -d.tdsMinor],
      ]),
    }),
    finish({
      ...base,
      type: 'REVERSAL',
      idempotencyKey: `fee-sweep:${input.payoutId}:${input.transferRef}`,
      memo: 'Partial reversal of the on-hold transfer: fees and withholdings to HunchLabs',
      entries: lines(input, [
        ['PLATFORM_CASH', deductions],
        ['PROVIDER_CLEARING', -deductions],
      ]),
    }),
  ];
  if (net > 0n) {
    journals.push(
      finish({
        ...base,
        type: 'PAYOUT_RELEASED',
        idempotencyKey: `release:${input.payoutId}:${input.transferRef}`,
        memo: `Tranche ${input.tranche} released to the seller`,
        entries: lines(input, [
          ['SELLER_PAYABLE', net],
          ['PROVIDER_CLEARING', -net],
        ]),
      }),
    );
  }
  return journals;
}

/** `GATEWAY_FEE` (daily settlement recon): Dr GATEWAY_FEE_EXPENSE (+ Dr GST_INPUT_CREDIT) / Cr PLATFORM_CASH. */
export function gatewayFeeJournal(
  input: Scope & { paymentId: string; feeMinor: bigint; taxMinor: bigint; occurredAt: Date },
): JournalSpec {
  nonNegative('Gateway fee', input.feeMinor);
  nonNegative('Gateway fee tax', input.taxMinor);
  positive('Gateway fee total', input.feeMinor + input.taxMinor);
  return finish({
    type: 'GATEWAY_FEE',
    idempotencyKey: `gateway-fee:${input.paymentId}`,
    referenceType: 'Payment',
    referenceId: input.paymentId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
    memo: 'Payment gateway and Route fees (HunchLabs cost)',
    entries: lines({ ...input, preorderId: null }, [
      ['GATEWAY_FEE_EXPENSE', input.feeMinor],
      ['GST_INPUT_CREDIT', input.taxMinor],
      ['PLATFORM_CASH', -(input.feeMinor + input.taxMinor)],
    ]),
  });
}

/**
 * `CHARGEBACK` lost: the PA debits HunchLabs' balance. Dr CHARGEBACK_LOSS (or Dr SELLER_PAYABLE
 * when recovered from the seller's earnings) / Cr PLATFORM_CASH.
 */
export function chargebackLossJournal(
  input: Scope & { chargebackId: string; amountMinor: bigint; occurredAt: Date; recoverFromSeller?: boolean },
): JournalSpec {
  positive('Chargeback amount', input.amountMinor);
  return finish({
    type: 'CHARGEBACK',
    idempotencyKey: `chargeback:${input.chargebackId}`,
    referenceType: 'Chargeback',
    referenceId: input.chargebackId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
    memo: 'Chargeback lost: amount debited from the platform balance',
    entries: lines(input, [
      [input.recoverFromSeller ? 'SELLER_PAYABLE' : 'CHARGEBACK_LOSS', input.amountMinor],
      ['PLATFORM_CASH', -input.amountMinor],
    ]),
  });
}

/**
 * Lost chargeback on a pre-order whose money was still on hold: the on-hold transfers are
 * reversed into HunchLabs' balance (`REVERSAL`: Dr PLATFORM_CASH / Cr PROVIDER_CLEARING) and the
 * buyer liability is extinguished against the loss (`ADJUSTMENT`: Dr BUYER_LIABILITY / Cr CHARGEBACK_LOSS),
 * because the buyer was repaid through the card network.
 */
export function chargebackRecoveryJournals(
  input: Scope & { chargebackId: string; recoveredMinor: bigint; occurredAt: Date },
): JournalSpec[] {
  positive('Recovered amount', input.recoveredMinor);
  const base = {
    referenceType: 'Chargeback',
    referenceId: input.chargebackId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
  };
  return [
    finish({
      ...base,
      type: 'REVERSAL',
      idempotencyKey: `chargeback-reversal:${input.chargebackId}`,
      memo: 'On-hold transfers reversed after a lost chargeback',
      entries: lines(input, [
        ['PLATFORM_CASH', input.recoveredMinor],
        ['PROVIDER_CLEARING', -input.recoveredMinor],
      ]),
    }),
    finish({
      ...base,
      type: 'ADJUSTMENT',
      idempotencyKey: `chargeback-liability:${input.chargebackId}`,
      memo: 'Buyer repaid through the chargeback: liability released against the loss',
      entries: lines(input, [
        ['BUYER_LIABILITY', input.recoveredMinor],
        ['CHARGEBACK_LOSS', -input.recoveredMinor],
      ]),
    }),
  ];
}

/**
 * `RESERVE_FUNDED` (D-5): 0.5 % of filled GMV on batches that take Tranche A, appropriated from
 * platform revenue: Dr PLATFORM_FEE_REVENUE / Cr BUYER_PROTECTION_RESERVE.
 */
export function reserveFundingJournal(
  input: { batchId: string; organisationId: string; payoutId: string; amountMinor: bigint; occurredAt: Date },
): JournalSpec {
  positive('Reserve contribution', input.amountMinor);
  return finish({
    type: 'RESERVE_FUNDED',
    idempotencyKey: `reserve:${input.batchId}`,
    referenceType: 'Payout',
    referenceId: input.payoutId,
    batchId: input.batchId,
    organisationId: input.organisationId,
    occurredAt: input.occurredAt,
    memo: 'Buyer Protection reserve contribution on a Tranche A batch',
    entries: lines({ batchId: input.batchId, organisationId: input.organisationId }, [
      ['PLATFORM_FEE_REVENUE', input.amountMinor],
      ['BUYER_PROTECTION_RESERVE', -input.amountMinor],
    ]),
  });
}

/** Account balances (Σ signed amounts) of a set of journals, e.g. to check I-2 in tests. */
export function balancesOf(journals: readonly JournalSpec[]): Map<LedgerAccount, bigint> {
  const out = new Map<LedgerAccount, bigint>();
  for (const journal of journals) {
    for (const entry of journal.entries) out.set(entry.account, (out.get(entry.account) ?? 0n) + entry.amountMinor);
  }
  return out;
}

/** I-2 on a set of balances: held at the PA equals what is owed to buyers and to the seller. */
export function heldIdentityHolds(balances: ReadonlyMap<LedgerAccount, bigint>): boolean {
  const held = balances.get('PROVIDER_CLEARING') ?? 0n;
  const owed = (balances.get('BUYER_LIABILITY') ?? 0n) + (balances.get('SELLER_ON_HOLD') ?? 0n) + (balances.get('SELLER_PAYABLE') ?? 0n);
  return held === -owed;
}
