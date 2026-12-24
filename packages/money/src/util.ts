import { randomInt } from 'node:crypto';

/** BigInt paise → JSON number for DTOs (amounts stay far below 2^53, contracts enforce it). */
export function toNumberMinor(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === 'bigint' ? Number(value) : value;
  if (!Number.isSafeInteger(n)) throw new RangeError('Amount exceeds the safe integer range.');
  return n;
}

export function toBigIntMinor(value: bigint | number | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new RangeError('Amount must be a safe integer.');
    return BigInt(value);
  }
  return BigInt(value);
}

export const sumBigInt = (values: Iterable<bigint>): bigint => {
  let total = 0n;
  for (const value of values) total += value;
  return total;
};

export const minBigInt = (a: bigint, b: bigint): bigint => (a < b ? a : b);
export const maxBigInt = (a: bigint, b: bigint): bigint => (a > b ? a : b);

export const addMinutes = (at: Date, minutes: number): Date => new Date(at.getTime() + minutes * 60_000);
export const addHours = (at: Date, hours: number): Date => new Date(at.getTime() + hours * 3_600_000);
export const addDays = (at: Date, days: number): Date => new Date(at.getTime() + days * 86_400_000);

const IST_OFFSET_MS = 330 * 60_000;

/** Wall-clock parts in India Standard Time (UTC+05:30, no DST). */
export function istParts(at: Date): { year: number; month: number; day: number; weekday: number } {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1, day: ist.getUTCDate(), weekday: ist.getUTCDay() };
}

/**
 * Adds business days (Mon–Fri in IST; public holidays are not modelled, which only ever makes
 * the deadline earlier-or-equal to the legal one, never later).
 */
export function addBusinessDays(at: Date, days: number): Date {
  let cursor = at;
  let remaining = days;
  while (remaining > 0) {
    cursor = addDays(cursor, 1);
    const { weekday } = istParts(cursor);
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }
  return cursor;
}

/** Indian financial year label for a date (1 Apr – 31 Mar, IST): 2026-12-24 → "26-27". */
export function financialYearLabel(at: Date): string {
  const { year, month } = istParts(at);
  const start = month >= 4 ? year : year - 1;
  const yy = (n: number) => String(n % 100).padStart(2, '0');
  return `${yy(start)}-${yy(start + 1)}`;
}

/** Calendar month in IST as "YYYY-MM" (tax withholding period of supply). */
export function istPeriod(at: Date): string {
  const { year, month } = istParts(at);
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Two-digit IST year used in human document numbers (HL-PO-26-…, HL-GR-26-…). */
export function istYearSuffix(at: Date): string {
  return String(istParts(at).year % 100).padStart(2, '0');
}

/** Random numeric suffix (≥ 6 digits) for pre-order and ticket numbers; uniqueness is enforced by the DB. */
export function randomDocumentDigits(digits = 9): string {
  let out = String(randomInt(1, 10));
  for (let i = 1; i < digits; i += 1) out += String(randomInt(0, 10));
  return out;
}

/** Masks a phone number for seller/ops views: +91 98•••••210. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return '•••';
  return `+${digits.slice(0, 4)}${'•'.repeat(Math.max(digits.length - 7, 1))}${digits.slice(-3)}`;
}

/** First name + last initial ("Asha K."). */
export function maskName(name: string | null | undefined): string {
  if (!name) return 'Buyer';
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? 'Buyer';
  const last = parts.length > 1 ? `${(parts[parts.length - 1] ?? '').charAt(0).toUpperCase()}.` : '';
  return last ? `${first} ${last}` : first;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}
