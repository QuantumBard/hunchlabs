/**
 * One-time-code flow helpers (Plan 01 §4.1, K-2). Framework-free: contact parsing, the pending
 * verification kept in `sessionStorage` between "send code" and "verify", and the resend
 * cooldown. There are no account types: buying is the default capability and selling comes from
 * workspace memberships (Plan 01 §2.1).
 */
import { emailSchema, normaliseIndianMobile, type UserIntent } from '@hunchlabs/contracts';

export type VerificationChannel = 'sms' | 'email';
export type VerificationFlow = 'signin' | 'signup' | 'recover' | 'email_change' | 'phone_change';
/** Supabase `verifyOtp` types used by HunchLabs. */
export type VerificationType = 'sms' | 'email' | 'recovery' | 'phone_change' | 'email_change';

export interface PendingConsent {
  ageConfirmed: true;
  marketing?: { email?: boolean; whatsapp?: boolean; sms?: boolean };
}

export interface PendingVerification {
  /** E.164 phone (`+91…`) or lower-cased email. */
  contact: string;
  channel: VerificationChannel;
  flow: VerificationFlow;
  /** Ticked on the create-account tab; the verify page bootstraps with it. */
  consent?: PendingConsent;
  redirect?: string;
  intent?: UserIntent;
  /** When the last code was sent (ms since epoch). */
  sentAt: number;
}

const STORAGE_KEY = 'hunchlabs.auth.pending.v2';
/** Pending state older than this is discarded (codes expire well before). */
export const PENDING_MAX_AGE_MS = 60 * 60 * 1000;
export const RESEND_COOLDOWN_SEC = 60;
export const OTP_LENGTH = 6;
/** After this many wrong codes the form suggests requesting a new one. */
export const OTP_ATTEMPTS_BEFORE_HINT = 5;

const FLOWS: readonly VerificationFlow[] = ['signin', 'signup', 'recover', 'email_change', 'phone_change'];

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function isPendingVerification(value: unknown): value is PendingVerification {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.contact === 'string' &&
    (v.channel === 'sms' || v.channel === 'email') &&
    typeof v.flow === 'string' &&
    (FLOWS as readonly string[]).includes(v.flow) &&
    typeof v.sentAt === 'number' &&
    (v.consent === undefined ||
      (typeof v.consent === 'object' && v.consent !== null && (v.consent as { ageConfirmed?: unknown }).ageConfirmed === true)) &&
    (v.redirect === undefined || typeof v.redirect === 'string') &&
    (v.intent === undefined || v.intent === 'BUYER' || v.intent === 'SELLER')
  );
}

export function parsePendingVerification(raw: string | null, now: number = Date.now()): PendingVerification | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPendingVerification(parsed)) return null;
    if (now - parsed.sentAt > PENDING_MAX_AGE_MS || parsed.sentAt - now > 60_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePendingVerification(pending: PendingVerification): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Storage full or disabled: the verify page asks the user to start again.
  }
  notifyPendingListeners();
}

export function readPendingVerification(): PendingVerification | null {
  try {
    return parsePendingVerification(storage()?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return null;
  }
}

export function clearPendingVerification(): void {
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyPendingListeners();
}

/** Records a resend: same pending state, new `sentAt`. */
export function markCodeResent(now: number = Date.now()): PendingVerification | null {
  const pending = readPendingVerification();
  if (!pending) return null;
  const next = { ...pending, sentAt: now };
  savePendingVerification(next);
  return next;
}

// Tiny external store so components can read the pending state without effects.
const pendingListeners = new Set<() => void>();
let snapshotRaw: string | null | undefined;
let snapshotValue: PendingVerification | null = null;

function notifyPendingListeners(): void {
  pendingListeners.forEach((listener) => listener());
}

export function subscribePendingVerification(listener: () => void): () => void {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}

/** Referentially stable snapshot (for `useSyncExternalStore`). */
export function getPendingVerificationSnapshot(): PendingVerification | null {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    snapshotValue = parsePendingVerification(raw);
  }
  return snapshotValue;
}

export type ParsedContact =
  | { channel: 'sms'; value: string; display: string }
  | { channel: 'email'; value: string; display: string };

/**
 * "Mobile number or email": Indian mobiles only (`+91` + 6–9 + nine digits, in any common
 * spelling) or an email address. Returns `null` for anything else (landlines, other countries).
 */
export function parseContact(input: string): ParsedContact | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const parsed = emailSchema.safeParse(trimmed);
    return parsed.success ? { channel: 'email', value: parsed.data, display: parsed.data } : null;
  }
  const phone = normaliseIndianMobile(trimmed);
  return phone ? { channel: 'sms', value: phone, display: formatIndianMobile(phone) } : null;
}

/** `+919876543210` → `+91 98765 43210`. Supabase stores phones without `+`; both work. */
export function formatIndianMobile(phone: string): string {
  const e164 = normaliseIndianMobile(phone) ?? phone;
  const national = e164.startsWith('+91') ? e164.slice(3) : e164;
  return national.length === 10 ? `+91 ${national.slice(0, 5)} ${national.slice(5)}` : e164;
}

/** `+91 98•••••10` / `a•••@kora.in`. */
export function maskContact(contact: string): string {
  if (contact.includes('@')) {
    const [local = '', domain = ''] = contact.split('@');
    const first = local.slice(0, 1);
    return `${first}•••@${domain}`;
  }
  const e164 = normaliseIndianMobile(contact) ?? contact;
  const national = e164.startsWith('+91') ? e164.slice(3) : e164.replace(/^\+/, '');
  if (national.length < 4) return '•••';
  return `+91 ${national.slice(0, 2)}•••••${national.slice(-2)}`;
}

/** Seconds left before another code may be requested (0 when allowed). */
export function secondsUntilResend(sentAt: number, now: number = Date.now(), cooldownSec = RESEND_COOLDOWN_SEC): number {
  const elapsed = Math.floor((now - sentAt) / 1000);
  return Math.max(0, Math.min(cooldownSec, cooldownSec - elapsed));
}

/** The Supabase `verifyOtp` type for a flow and channel. */
export function verifyTypeFor(flow: VerificationFlow, channel: VerificationChannel): VerificationType {
  if (flow === 'recover') return 'recovery';
  if (flow === 'email_change') return 'email_change';
  if (flow === 'phone_change') return 'phone_change';
  return channel === 'sms' ? 'sms' : 'email';
}

export function isCompleteOtp(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}
