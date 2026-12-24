import { DomainError } from './errors.js';
import type { GstRegistrationMode } from './vocabulary.js';

/**
 * Submit-time batch validation (Plan 02 §5.1, §5.2, I-10, I-11) and the canonical JSON used
 * for the immutable terms checksum (§5.3, I-8). All limits are joint Plan 02/03 numbers (D-8)
 * and configurable.
 */

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

export interface BatchLimits {
  /** Cutoff 7–30 days after opensAt (Plan 03 D10). */
  minLiveWindowDays: number;
  maxLiveWindowDays: number;
  /** One cutoff extension of ≤ 14 days (§5.6). */
  maxCutoffExtensionDays: number;
  /** estProductionStartAt ≤ cutoff + 7 days. */
  maxProductionStartAfterCutoffDays: number;
  /** estDispatchBy ≤ cutoff + 45 days. */
  maxDispatchAfterCutoffDays: number;
  /** dispatchDeadlineAt = estDispatchBy + 7 days. §7.1 says 14; §5.1 and D-8 say 7 (used). */
  dispatchGraceDays: number;
  /** First dispatch delay ≤ 21 days (§5.6). */
  maxFirstDelayDays: number;
  /** First payment → estDispatchBy ≤ 90 days. */
  plannedHoldingMaxDays: number;
  /** First payment → latest possible dispatchDeadlineAt (incl. one max delay) ≤ 120 days. */
  hardHoldingMaxDays: number;
  minTiers: number;
  maxTiers: number;
  /** Target ≥ minimum tier price × 10 (sanity). */
  minTargetTierPriceMultiple: number;
  /** maxUnits ≤ 3 × MOQ (default capacity rule). */
  maxUnitsMoqMultiple: number;
  /** Cutoff fixed at 23:59:59 IST of a date. */
  requireCutoffEndOfDayIst: boolean;
}

export const DEFAULT_BATCH_LIMITS: BatchLimits = Object.freeze({
  minLiveWindowDays: 7,
  maxLiveWindowDays: 30,
  maxCutoffExtensionDays: 14,
  maxProductionStartAfterCutoffDays: 7,
  maxDispatchAfterCutoffDays: 45,
  dispatchGraceDays: 7,
  maxFirstDelayDays: 21,
  plannedHoldingMaxDays: 90,
  hardHoldingMaxDays: 120,
  minTiers: 1,
  maxTiers: 5,
  minTargetTierPriceMultiple: 10,
  maxUnitsMoqMultiple: 3,
  requireCutoffEndOfDayIst: true,
});

/** `dispatchDeadlineAt = estDispatchBy + dispatchGraceDays`. */
export function computeDispatchDeadlineAt(estDispatchBy: Date, limits: BatchLimits = DEFAULT_BATCH_LIMITS): Date {
  return new Date(estDispatchBy.getTime() + limits.dispatchGraceDays * DAY_MS);
}

/** True when `at` is 23:59:59.xxx in IST (UTC+05:30). */
export function isEndOfDayIst(at: Date): boolean {
  const msOfDay = (((at.getTime() + IST_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
  return msOfDay >= DAY_MS - 1000;
}

export interface BatchTermsTierInput {
  priceMinor: bigint;
  mrpMinor: bigint;
  unitsPerItem: number;
  maxQtyPerBuyer: number;
}

export interface BatchTermsZoneInput {
  code: string;
  /**
   * States the zone rule covers, resolved by the caller (a `{states}` rule maps directly;
   * pincode/prefix rules map through the pincode directory). Must be non-empty.
   */
  coveredStateCodes: readonly string[];
  deliveryFeeMinor: bigint;
}

export interface BatchTermsInput {
  targetCapitalMinor: bigint;
  /** `SellerProfile.maxBatchTargetMinor` (I-10). */
  sellerMaxBatchTargetMinor: bigint;
  moqUnits: number;
  maxUnits: number;
  maxUnitsPerBuyer: number;
  tiers: readonly BatchTermsTierInput[];
  zones: readonly BatchTermsZoneInput[];
  gstMode: GstRegistrationMode;
  /** Seller's home state (`SellerProfile.gstStateCode`). */
  sellerStateCode: string;
  opensAt: Date;
  cutoffAt: Date;
  estProductionStartAt: Date;
  estDispatchFrom: Date;
  estDispatchBy: Date;
  dispatchDeadlineAt: Date;
  /** For amendments: the first captured payment. Defaults to opensAt at submit. */
  firstPaymentAt?: Date;
  /** Release-policy pre-order cap (advance batches): every tier must be buyable once. */
  maxPreorderTotalMinor?: bigint | null;
}

export type BatchTermsViolationCode =
  | 'TARGET_NOT_POSITIVE'
  | 'TARGET_ABOVE_SELLER_CAP'
  | 'TARGET_BELOW_MIN_TIER_MULTIPLE'
  | 'MOQ_INVALID'
  | 'MAX_UNITS_BELOW_MOQ'
  | 'MAX_UNITS_ABOVE_MOQ_MULTIPLE'
  | 'MAX_UNITS_PER_BUYER_INVALID'
  | 'TIER_COUNT_OUT_OF_RANGE'
  | 'TIER_PRICE_NOT_POSITIVE'
  | 'TIER_PRICE_ABOVE_MRP'
  | 'TIER_UNITS_INVALID'
  | 'TIER_MAX_QTY_INVALID'
  | 'TIER_PRICE_ABOVE_PREORDER_CAP'
  | 'NO_ZONES'
  | 'ZONE_EMPTY'
  | 'DUPLICATE_ZONE_CODE'
  | 'ZONE_FEE_NEGATIVE'
  | 'ZONE_OUTSIDE_HOME_STATE'
  | 'LIVE_WINDOW_TOO_SHORT'
  | 'LIVE_WINDOW_TOO_LONG'
  | 'CUTOFF_NOT_END_OF_DAY_IST'
  | 'PRODUCTION_START_TOO_LATE'
  | 'DISPATCH_WINDOW_INVALID'
  | 'DISPATCH_BEFORE_CUTOFF'
  | 'DISPATCH_TOO_LATE'
  | 'DISPATCH_DEADLINE_MISMATCH'
  | 'PLANNED_HOLDING_TOO_LONG'
  | 'HARD_HOLDING_TOO_LONG';

export interface BatchTermsViolation {
  code: BatchTermsViolationCode;
  /** Field path for `fieldErrors`, e.g. `tiers[1].priceMinor`. */
  path: string;
}

/** §5.2 submit-time validation. Returns every violation (empty = valid). */
export function batchTermsViolations(
  input: BatchTermsInput,
  limits: BatchLimits = DEFAULT_BATCH_LIMITS,
): BatchTermsViolation[] {
  const v: BatchTermsViolation[] = [];
  const add = (code: BatchTermsViolationCode, path: string): void => {
    v.push({ code, path });
  };

  // Target and capacity
  if (input.targetCapitalMinor <= 0n) add('TARGET_NOT_POSITIVE', 'targetCapitalMinor');
  if (input.targetCapitalMinor > input.sellerMaxBatchTargetMinor) {
    add('TARGET_ABOVE_SELLER_CAP', 'targetCapitalMinor');
  }
  if (!Number.isSafeInteger(input.moqUnits) || input.moqUnits < 1) add('MOQ_INVALID', 'moqUnits');
  if (!Number.isSafeInteger(input.maxUnits) || input.maxUnits < input.moqUnits) {
    add('MAX_UNITS_BELOW_MOQ', 'maxUnits');
  } else if (input.maxUnits > input.moqUnits * limits.maxUnitsMoqMultiple) {
    add('MAX_UNITS_ABOVE_MOQ_MULTIPLE', 'maxUnits');
  }
  if (
    !Number.isSafeInteger(input.maxUnitsPerBuyer) ||
    input.maxUnitsPerBuyer < 1 ||
    input.maxUnitsPerBuyer > input.maxUnits
  ) {
    add('MAX_UNITS_PER_BUYER_INVALID', 'maxUnitsPerBuyer');
  }

  // Tiers
  if (input.tiers.length < limits.minTiers || input.tiers.length > limits.maxTiers) {
    add('TIER_COUNT_OUT_OF_RANGE', 'tiers');
  }
  input.tiers.forEach((tier, i) => {
    if (tier.priceMinor <= 0n) add('TIER_PRICE_NOT_POSITIVE', `tiers[${i}].priceMinor`);
    if (tier.priceMinor > tier.mrpMinor) add('TIER_PRICE_ABOVE_MRP', `tiers[${i}].priceMinor`);
    if (!Number.isSafeInteger(tier.unitsPerItem) || tier.unitsPerItem < 1) {
      add('TIER_UNITS_INVALID', `tiers[${i}].unitsPerItem`);
    }
    if (!Number.isSafeInteger(tier.maxQtyPerBuyer) || tier.maxQtyPerBuyer < 1) {
      add('TIER_MAX_QTY_INVALID', `tiers[${i}].maxQtyPerBuyer`);
    }
    if (
      input.maxPreorderTotalMinor !== undefined &&
      input.maxPreorderTotalMinor !== null &&
      tier.priceMinor > input.maxPreorderTotalMinor
    ) {
      add('TIER_PRICE_ABOVE_PREORDER_CAP', `tiers[${i}].priceMinor`);
    }
  });
  const prices = input.tiers.map((t) => t.priceMinor).filter((p) => p > 0n);
  if (prices.length > 0) {
    const minPrice = prices.reduce((a, b) => (b < a ? b : a));
    if (input.targetCapitalMinor < minPrice * BigInt(limits.minTargetTierPriceMultiple)) {
      add('TARGET_BELOW_MIN_TIER_MULTIPLE', 'targetCapitalMinor');
    }
  }

  // Zones (I-11: unregistered-enrolled and composition sellers are intra-state only)
  if (input.zones.length === 0) add('NO_ZONES', 'zones');
  const intraStateOnly = input.gstMode !== 'REGULAR';
  const home = input.sellerStateCode.trim().toUpperCase();
  const zoneCodes = new Set<string>();
  input.zones.forEach((zone, i) => {
    if (zoneCodes.has(zone.code)) add('DUPLICATE_ZONE_CODE', `zones[${i}].code`);
    zoneCodes.add(zone.code);
    if (zone.coveredStateCodes.length === 0) add('ZONE_EMPTY', `zones[${i}]`);
    if (zone.deliveryFeeMinor < 0n) add('ZONE_FEE_NEGATIVE', `zones[${i}].deliveryFeeMinor`);
    if (intraStateOnly && zone.coveredStateCodes.some((s) => s.trim().toUpperCase() !== home)) {
      add('ZONE_OUTSIDE_HOME_STATE', `zones[${i}]`);
    }
  });

  // Dates
  const opens = input.opensAt.getTime();
  const cutoff = input.cutoffAt.getTime();
  const window = cutoff - opens;
  if (window < limits.minLiveWindowDays * DAY_MS) add('LIVE_WINDOW_TOO_SHORT', 'cutoffAt');
  if (window > limits.maxLiveWindowDays * DAY_MS) add('LIVE_WINDOW_TOO_LONG', 'cutoffAt');
  if (limits.requireCutoffEndOfDayIst && !isEndOfDayIst(input.cutoffAt)) {
    add('CUTOFF_NOT_END_OF_DAY_IST', 'cutoffAt');
  }
  if (input.estProductionStartAt.getTime() > cutoff + limits.maxProductionStartAfterCutoffDays * DAY_MS) {
    add('PRODUCTION_START_TOO_LATE', 'estProductionStartAt');
  }
  const dispatchFrom = input.estDispatchFrom.getTime();
  const dispatchBy = input.estDispatchBy.getTime();
  if (dispatchFrom > dispatchBy) add('DISPATCH_WINDOW_INVALID', 'estDispatchFrom');
  if (dispatchFrom < cutoff) add('DISPATCH_BEFORE_CUTOFF', 'estDispatchFrom');
  if (dispatchBy > cutoff + limits.maxDispatchAfterCutoffDays * DAY_MS) {
    add('DISPATCH_TOO_LATE', 'estDispatchBy');
  }
  if (input.dispatchDeadlineAt.getTime() !== computeDispatchDeadlineAt(input.estDispatchBy, limits).getTime()) {
    add('DISPATCH_DEADLINE_MISMATCH', 'dispatchDeadlineAt');
  }
  const firstPayment = (input.firstPaymentAt ?? input.opensAt).getTime();
  if (dispatchBy - firstPayment > limits.plannedHoldingMaxDays * DAY_MS) {
    add('PLANNED_HOLDING_TOO_LONG', 'estDispatchBy');
  }
  const latestDeadline = input.dispatchDeadlineAt.getTime() + limits.maxFirstDelayDays * DAY_MS;
  if (latestDeadline - firstPayment > limits.hardHoldingMaxDays * DAY_MS) {
    add('HARD_HOLDING_TOO_LONG', 'dispatchDeadlineAt');
  }
  return v;
}

/**
 * RFC 8785 (JCS) canonical JSON: no whitespace, object keys sorted by UTF-16 code units,
 * strings and numbers serialised as ECMAScript `JSON.stringify` does. Extensions, documented
 * because the snapshot is stored as jsonb and re-verified on read (I-8):
 * - `bigint` → decimal string (jsonb stores money as strings, so the checksum survives a
 *   round trip);
 * - `Date` and other values with `toJSON()` are serialised through `toJSON()`;
 * - `undefined` object members are omitted.
 * Throws on non-finite numbers, `undefined` array items, functions, symbols, Map/Set and cycles.
 * The caller computes `sha256(canonicalJson(snapshot))`.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, new Set());
}

function serialize(value: unknown, stack: Set<object>): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) {
        throw new DomainError('CANONICAL_JSON_INVALID', 'Non-finite numbers are not JSON.');
      }
      return JSON.stringify(value);
    case 'bigint':
      return JSON.stringify(value.toString());
    case 'string':
      return JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new DomainError('CANONICAL_JSON_INVALID', `Cannot serialise a ${typeof value}.`);
  }
  const obj = value as object;
  if (obj instanceof Map || obj instanceof Set) {
    throw new DomainError('CANONICAL_JSON_INVALID', 'Map and Set are not JSON.');
  }
  const withToJson = obj as { toJSON?: unknown };
  if (typeof withToJson.toJSON === 'function') {
    return serialize((withToJson.toJSON as () => unknown).call(obj), stack);
  }
  if (stack.has(obj)) {
    throw new DomainError('CANONICAL_JSON_INVALID', 'Cyclic structures are not JSON.');
  }
  stack.add(obj);
  try {
    if (Array.isArray(obj)) {
      const items = obj.map((item: unknown) => {
        if (item === undefined) {
          throw new DomainError('CANONICAL_JSON_INVALID', 'Arrays must not contain undefined.');
        }
        return serialize(item, stack);
      });
      return `[${items.join(',')}]`;
    }
    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const members: string[] = [];
    for (const key of keys) {
      const member = record[key];
      if (member === undefined) continue;
      members.push(`${JSON.stringify(key)}:${serialize(member, stack)}`);
    }
    return `{${members.join(',')}}`;
  } finally {
    stack.delete(obj);
  }
}
