import { formatInr, humaniseEnum } from '@hunchlabs/ui';

const DATE_TIME = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const DATE = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : `${DATE_TIME.format(date)} IST`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : DATE.format(date);
}

export function formatMoney(minor: number | null | undefined): string {
  return typeof minor === 'number' ? formatInr(minor, { paise: 'always' }) : '—';
}

export function shortId(id: string | null | undefined): string {
  return id ? id.slice(0, 8) : '—';
}

/** Readable label for enum values (`VIDEO_CALL`) and camelCase keys (`paymentUtrLast6Matched`). */
export function label(value: string | null | undefined): string {
  if (!value) return '—';
  const words = value.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([0-9])([A-Za-z])/g, '$1 $2');
  return humaniseEnum(words)
    .replace(/\b(utr|upi|gst|gstin|pan|kyb|kyc|fssai|otp|ifsc|mfa|id)\b/gi, (word) => word.toUpperCase())
    .replace(/\bPreorder\b/g, 'Pre-order')
    .replace(/\bpreorder\b/g, 'pre-order');
}

/** Today in India as YYYY-MM-DD (reconciliation runs per IST day). */
export function todayIst(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
