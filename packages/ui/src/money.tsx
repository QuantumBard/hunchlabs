import type { HTMLAttributes } from 'react';
import { cn } from './utils.js';

/**
 * INR display helpers that never use floating-point arithmetic on money. Amounts are integer paise
 * (minor units); grouping follows the Indian system (₹1,50,000.00), independent of the runtime's
 * ICU data so server and browser renders always match.
 */

/** `1234567` → `12,34,567` (Indian digit grouping: last three, then pairs). */
export function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) groups.unshift(rest);
  return `${groups.join(',')},${lastThree}`;
}

export type PaiseDisplay = 'auto' | 'always' | 'never';

export interface FormatInrOptions {
  /** `auto` (default) shows paise only when non-zero; `always` shows `.00`; `never` rounds half-up to rupees. */
  paise?: PaiseDisplay | undefined;
  /** Render 0 as "Free" (delivery fees). */
  zeroAsFree?: boolean | undefined;
  /** Prefix positive amounts with "+" (ledger lines). */
  signed?: boolean | undefined;
}

/**
 * Formats integer paise as INR: `4900` → `₹49`, `4950` → `₹49.50`, `15000000` → `₹1,50,000`,
 * `-26460` → `−₹264.60`.
 */
export function formatInr(amountMinor: number, options: FormatInrOptions = {}): string {
  if (!Number.isSafeInteger(amountMinor)) return '₹—';
  if (amountMinor === 0 && options.zeroAsFree) return 'Free';
  const negative = amountMinor < 0;
  let abs = Math.abs(amountMinor);
  const mode = options.paise ?? 'auto';
  if (mode === 'never') {
    abs = Math.floor((abs + 50) / 100) * 100;
  }
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  const showPaise = mode === 'always' || (mode === 'auto' && paise !== 0);
  const body = `₹${groupIndianDigits(String(rupees))}${showPaise ? `.${String(paise).padStart(2, '0')}` : ''}`;
  if (negative && abs !== 0) return `−${body}`;
  if (options.signed && abs !== 0) return `+${body}`;
  return body;
}

/** Spoken form for screen readers: `₹1,50,000.50` → "1,50,000 rupees 50 paise". */
export function inrAccessibleLabel(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor)) return 'amount unavailable';
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  const parts = [`${groupIndianDigits(String(rupees))} rupees`];
  if (paise !== 0) parts.push(`${paise} paise`);
  return `${negative ? 'minus ' : ''}${parts.join(' ')}`;
}

/**
 * Parses a rupee amount typed by a person (`"1,50,000"`, `"49.5"`, `"₹ 490.00"`) into integer paise
 * without floats. Returns null for anything that is not a non-negative amount with ≤ 2 decimals.
 */
export function parseInrToMinor(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole = '0', fraction = ''] = cleaned.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0') || '0');
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Paise → editable rupee string (`4950` → `"49.50"`, `4900` → `"49"`). */
export function minorToRupeeInput(amountMinor: number | null | undefined): string {
  if (amountMinor === null || amountMinor === undefined || !Number.isSafeInteger(amountMinor) || amountMinor < 0) return '';
  const rupees = Math.floor(amountMinor / 100);
  const paise = amountMinor % 100;
  return paise === 0 ? String(rupees) : `${rupees}.${String(paise).padStart(2, '0')}`;
}

/** Basis points → percent text without floats: `3000` → `30%`, `2550` → `25.5%`, `5` → `0.05%`. */
export function formatBpsPercent(bps: number, options: { floor?: boolean } = {}): string {
  if (!Number.isFinite(bps)) return '—';
  const value = Math.trunc(bps);
  if (options.floor) return `${Math.floor(value / 100)}%`;
  const whole = Math.trunc(value / 100);
  const fraction = Math.abs(value % 100);
  if (fraction === 0) return `${whole}%`;
  const decimals = String(fraction).padStart(2, '0').replace(/0+$/, '');
  return `${value < 0 && whole === 0 ? '-' : ''}${whole}.${decimals}%`;
}

export interface MoneyProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Integer paise. */
  minor: number;
  paise?: PaiseDisplay | undefined;
  zeroAsFree?: boolean | undefined;
  signed?: boolean | undefined;
}

/** `<Money minor={4950} />` → ₹49.50 with tabular figures and an accessible label. */
export function Money({ minor, paise, zeroAsFree, signed, className, ...props }: MoneyProps) {
  const text = formatInr(minor, { paise, zeroAsFree, signed });
  return (
    <span
      className={cn('tabular-nums whitespace-nowrap', className)}
      aria-label={text === 'Free' ? 'Free' : inrAccessibleLabel(minor)}
      {...props}
    >
      {text}
    </span>
  );
}
