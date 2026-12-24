import type { AttributionChannel } from '@hunchlabs/contracts';

/**
 * Batch progress port (Plan 02 §11.3 progress, Plan 03 D11 public progress).
 *
 * The catalogue/batch module only *reads* funding progress; the numbers belong to the money
 * module (pre-orders, payments, ledger). The default implementation
 * (`PrismaBatchProgressReader`) reads the denormalised `batches` counters (I-3) plus the
 * `preorders`/`preorder_items` rows. The money module installs its ledger-backed reader with
 * `BatchProgressReaderRegistry.register(reader)` (typically in `onModuleInit`); nothing in the
 * batches module has to change when it does.
 *
 * Amounts are integer paise (`bigint`). "Counting" pre-orders are
 * `COUNTING_PREORDER_STATUSES` with `riskStatus = CLEAR` (§8.2: HELD pre-orders are excluded
 * from committed capital until reviewed).
 */

/** Totals used on every surface (cards, batch page, worker milestones). */
export interface BatchProgressTotals {
  batchId: string;
  /** Σ items subtotal of counting pre-orders (GST-inclusive goods value, no delivery fees). */
  committedCapitalMinor: bigint;
  /** Σ base units of counting pre-orders. */
  committedUnits: number;
  /** Units held by PENDING_PAYMENT / reservations (capacity, I-4). */
  reservedUnits: number;
  /** RESERVE_THEN_PAY only: "reserved, not paid"; never on the funding bar. */
  reservedCapitalMinor: bigint;
  /** Counting pre-orders. */
  confirmedPreorderCount: number;
  /** Distinct buyers with a counting pre-order (the public "N buyers" number). */
  buyerCount: number;
}

/** Seller/admin view (`GET /batches/:batchId/progress`): totals plus aggregates, never PII. */
export interface BatchProgressFacts extends BatchProgressTotals {
  /** Risk-held pre-orders (excluded from committed capital). */
  heldPreorderCount: number;
  byTier: ReadonlyArray<{ tierId: string; code: string; items: number; units: number; capitalMinor: bigint }>;
  byZone: ReadonlyArray<{ zoneCode: string; preorders: number; units: number }>;
  /** `channel: null` = direct / unattributed. */
  byChannel: ReadonlyArray<{ channel: AttributionChannel | null; preorders: number; capitalMinor: bigint }>;
  asOf: Date;
}

export interface BatchProgressReader {
  /** Full breakdown for one batch. Unknown batch ids return zero totals. */
  readProgress(batchId: string): Promise<BatchProgressFacts>;
  /** Totals for many batches at once (public discovery cards, brand pages). */
  readTotals(batchIds: readonly string[]): Promise<ReadonlyMap<string, BatchProgressTotals>>;
}

export function emptyBatchProgressTotals(batchId: string): BatchProgressTotals {
  return {
    batchId,
    committedCapitalMinor: 0n,
    committedUnits: 0,
    reservedUnits: 0,
    reservedCapitalMinor: 0n,
    confirmedPreorderCount: 0,
    buyerCount: 0,
  };
}

/**
 * Indirection the rest of the API injects. Holds the default reader until another module
 * registers a replacement (last registration wins).
 */
export class BatchProgressReaderRegistry implements BatchProgressReader {
  private override: BatchProgressReader | null = null;

  constructor(private readonly fallback: BatchProgressReader) {}

  /** Install the authoritative (ledger-backed) reader. */
  register(reader: BatchProgressReader): void {
    this.override = reader;
  }

  /** The reader currently answering (for diagnostics and tests). */
  get active(): BatchProgressReader {
    return this.override ?? this.fallback;
  }

  readProgress(batchId: string): Promise<BatchProgressFacts> {
    return this.active.readProgress(batchId);
  }

  readTotals(batchIds: readonly string[]): Promise<ReadonlyMap<string, BatchProgressTotals>> {
    return this.active.readTotals(batchIds);
  }
}
