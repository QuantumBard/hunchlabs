import { DomainError } from './errors.js';
import { type RoundingMode, splitInclusiveTax } from './money.js';

/**
 * Server-side cart pricing (I-9, I-12): money never comes from client input. Prices are
 * recomputed from tier rows; the client's `confirmTotalMinor` must match exactly.
 */

export interface PricingTier {
  id: string;
  /** GST-inclusive price per item. */
  priceMinor: bigint;
  /** Base units consumed per item. */
  unitsPerItem: number;
  /** Tier-level cap per buyer (items). */
  maxQtyPerBuyer: number;
  /** Goods GST rate snapshot (bps), used for the per-line tax split. */
  gstRateBps: number;
}

export interface CartLineInput {
  tierId: string;
  quantity: number;
}

export interface PriceCartInput {
  tiers: readonly PricingTier[];
  lines: readonly CartLineInput[];
  /** Resolved delivery zone fee for the address (GST-inclusive, ≥ 0). */
  deliveryFeeMinor: bigint;
  /** Items this buyer already holds per tier (counting and in-flight pre-orders). */
  buyerExistingQtyByTier?: Readonly<Record<string, number>>;
  /** Base units this buyer already holds in the batch. */
  buyerExistingUnits?: number;
  /** Batch-wide per-buyer cap in base units (`maxUnitsPerBuyer`). */
  maxUnitsPerBuyer?: number;
  /** `maxUnits − committedUnits − reservedUnits` (I-4). Omit to skip the capacity check. */
  remainingUnits?: number;
  /** Release-policy cap on a pre-order's total (advance batches, §6.4 rule 4). */
  maxPreorderTotalMinor?: bigint | null;
  rounding?: RoundingMode;
}

export interface PricedLine {
  tierId: string;
  quantity: number;
  unitPriceMinor: bigint;
  /** quantity × unitPriceMinor (I-9). */
  lineTotalMinor: bigint;
  units: number;
  gstRateBps: number;
  taxableMinor: bigint;
  taxMinor: bigint;
}

export interface PricedCart {
  lines: PricedLine[];
  /** Σ lineTotalMinor (I-9). */
  itemsSubtotalMinor: bigint;
  deliveryFeeMinor: bigint;
  /** itemsSubtotalMinor + deliveryFeeMinor (I-9). */
  totalMinor: bigint;
  units: number;
}

export type CartViolationCode =
  | 'EMPTY_CART'
  | 'INVALID_QUANTITY'
  | 'DUPLICATE_TIER'
  | 'UNKNOWN_TIER'
  | 'INVALID_DELIVERY_FEE'
  | 'PER_BUYER_LIMIT_EXCEEDED'
  | 'SOLD_OUT'
  | 'PREORDER_TOTAL_LIMIT_EXCEEDED';

export interface CartViolation {
  code: CartViolationCode;
  /** Index into `lines` for line-level violations. */
  lineIndex?: number;
  tierId?: string;
  /** For PER_BUYER_LIMIT_EXCEEDED: which cap was hit. */
  limit?: 'TIER' | 'BATCH';
}

/**
 * Thrown by {@link priceCart}. `code` is the most significant violation (priority:
 * SOLD_OUT, PER_BUYER_LIMIT_EXCEEDED, PREORDER_TOTAL_LIMIT_EXCEEDED, then input errors), so it
 * maps directly onto the API error codes `SOLD_OUT` / `PER_BUYER_LIMIT_EXCEEDED`.
 */
export class CartValidationError extends DomainError {
  constructor(public readonly violations: readonly CartViolation[]) {
    super(primaryViolationCode(violations), `Cart is invalid: ${violations.map((v) => v.code).join(', ')}.`);
    this.name = 'CartValidationError';
  }
}

const VIOLATION_PRIORITY: readonly CartViolationCode[] = [
  'SOLD_OUT',
  'PER_BUYER_LIMIT_EXCEEDED',
  'PREORDER_TOTAL_LIMIT_EXCEEDED',
  'EMPTY_CART',
  'UNKNOWN_TIER',
  'DUPLICATE_TIER',
  'INVALID_QUANTITY',
  'INVALID_DELIVERY_FEE',
];

function primaryViolationCode(violations: readonly CartViolation[]): CartViolationCode {
  for (const code of VIOLATION_PRIORITY) {
    if (violations.some((v) => v.code === code)) return code;
  }
  return 'EMPTY_CART';
}

/** Prices a cart from tier rows; throws {@link CartValidationError} listing every violation. */
export function priceCart(input: PriceCartInput): PricedCart {
  const violations: CartViolation[] = [];
  const rounding = input.rounding ?? 'HALF_UP';
  if (input.lines.length === 0) violations.push({ code: 'EMPTY_CART' });
  if (input.deliveryFeeMinor < 0n) violations.push({ code: 'INVALID_DELIVERY_FEE' });

  const tiersById = new Map(input.tiers.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const lines: PricedLine[] = [];

  input.lines.forEach((line, lineIndex) => {
    if (seen.has(line.tierId)) {
      violations.push({ code: 'DUPLICATE_TIER', lineIndex, tierId: line.tierId });
      return;
    }
    seen.add(line.tierId);
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      violations.push({ code: 'INVALID_QUANTITY', lineIndex, tierId: line.tierId });
      return;
    }
    const tier = tiersById.get(line.tierId);
    if (!tier) {
      violations.push({ code: 'UNKNOWN_TIER', lineIndex, tierId: line.tierId });
      return;
    }
    const existing = input.buyerExistingQtyByTier?.[tier.id] ?? 0;
    if (existing + line.quantity > tier.maxQtyPerBuyer) {
      violations.push({ code: 'PER_BUYER_LIMIT_EXCEEDED', lineIndex, tierId: tier.id, limit: 'TIER' });
    }
    const lineTotalMinor = tier.priceMinor * BigInt(line.quantity);
    const split = splitInclusiveTax(lineTotalMinor, tier.gstRateBps, rounding);
    lines.push({
      tierId: tier.id,
      quantity: line.quantity,
      unitPriceMinor: tier.priceMinor,
      lineTotalMinor,
      units: line.quantity * tier.unitsPerItem,
      gstRateBps: tier.gstRateBps,
      taxableMinor: split.taxableMinor,
      taxMinor: split.taxMinor,
    });
  });

  const itemsSubtotalMinor = lines.reduce((acc, l) => acc + l.lineTotalMinor, 0n);
  const units = lines.reduce((acc, l) => acc + l.units, 0);
  const totalMinor = itemsSubtotalMinor + input.deliveryFeeMinor;

  if (
    input.maxUnitsPerBuyer !== undefined &&
    (input.buyerExistingUnits ?? 0) + units > input.maxUnitsPerBuyer
  ) {
    violations.push({ code: 'PER_BUYER_LIMIT_EXCEEDED', limit: 'BATCH' });
  }
  if (input.remainingUnits !== undefined && units > input.remainingUnits) {
    violations.push({ code: 'SOLD_OUT' });
  }
  if (
    input.maxPreorderTotalMinor !== undefined &&
    input.maxPreorderTotalMinor !== null &&
    totalMinor > input.maxPreorderTotalMinor
  ) {
    violations.push({ code: 'PREORDER_TOTAL_LIMIT_EXCEEDED' });
  }

  if (violations.length > 0) throw new CartValidationError(violations);
  return { lines, itemsSubtotalMinor, deliveryFeeMinor: input.deliveryFeeMinor, totalMinor, units };
}

/** Thrown when the client's confirmed total differs from the server-computed total (I-12). */
export class TotalMismatchError extends DomainError {
  constructor(
    public readonly expectedMinor: bigint,
    public readonly receivedMinor: bigint,
  ) {
    super('TOTAL_MISMATCH', 'The confirmed total does not match the current price.');
    this.name = 'TotalMismatchError';
  }
}

/** I-12: the client's `confirmTotalMinor` must equal the server total to the paisa. */
export function assertConfirmTotal(cart: Pick<PricedCart, 'totalMinor'>, confirmTotalMinor: bigint): void {
  if (cart.totalMinor !== confirmTotalMinor) {
    throw new TotalMismatchError(cart.totalMinor, confirmTotalMinor);
  }
}
