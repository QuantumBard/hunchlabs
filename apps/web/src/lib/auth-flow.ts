import type { WorkspaceSnapshot } from './demo-types';

export type VerificationFlowKind = 'signup' | 'recover';
export type AuthAccountRole = 'buyer' | 'seller';

export interface PendingVerification {
  name: string;
  contact: string;
  flow: VerificationFlowKind;
  accountType?: AuthAccountRole | undefined;
  enableBuyerAccess?: boolean | undefined;
  createdAt: number;
}

const PENDING_VERIFICATION_KEY = 'hunchlabs-pending-verification';
const SELLER_ACCOUNTS_KEY = 'hunchlabs-seller-accounts';
const ONBOARDED_SELLERS_KEY = 'hunchlabs-onboarded-sellers';
const ONBOARDED_BUYERS_KEY = 'hunchlabs-onboarded-buyers';

function readContactList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function appendContactToList(key: string, contact: string): void {
  if (typeof window === 'undefined') return;
  const normalized = contact.trim().toLowerCase();
  if (!normalized) return;
  try {
    const existing = readContactList(key);
    if (!existing.includes(normalized)) {
      window.localStorage.setItem(key, JSON.stringify([...existing, normalized]));
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function savePendingVerification(payload: Omit<PendingVerification, 'createdAt'>): void {
  if (typeof window === 'undefined') return;
  const record: PendingVerification = {
    ...payload,
    createdAt: Date.now(),
  };
  window.sessionStorage.setItem(PENDING_VERIFICATION_KEY, JSON.stringify(record));
}

export function readPendingVerification(): PendingVerification | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_VERIFICATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingVerification>;
    if (!parsed.contact || (parsed.flow !== 'signup' && parsed.flow !== 'recover')) {
      return null;
    }
    return {
      name: parsed.name ?? '',
      contact: parsed.contact,
      flow: parsed.flow,
      accountType: parsed.accountType === 'buyer' ? 'buyer' : 'seller',
      enableBuyerAccess: parsed.enableBuyerAccess ?? true,
      createdAt: parsed.createdAt ?? Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearPendingVerification(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(PENDING_VERIFICATION_KEY);
}

export function rememberSellerAccount(contact: string): void {
  appendContactToList(SELLER_ACCOUNTS_KEY, contact);
}

export function readRememberedSellerAccounts(): string[] {
  return readContactList(SELLER_ACCOUNTS_KEY);
}

export function rememberOnboardedSellerAccount(contact: string): void {
  appendContactToList(ONBOARDED_SELLERS_KEY, contact);
}

export function rememberOnboardedBuyerAccount(contact: string): void {
  appendContactToList(ONBOARDED_BUYERS_KEY, contact);
}

export function hasSellerAccountForContact(
  contact: string,
  snapshot: Pick<WorkspaceSnapshot, 'session' | 'teamMembers'>,
): boolean {
  const normalized = contact.trim().toLowerCase();
  if (!normalized) return false;
  if (
    snapshot.session.hasSellerAccount &&
    snapshot.session.emailOrPhone.trim().toLowerCase() === normalized
  ) {
    return true;
  }
  if (snapshot.teamMembers.some((member) => member.email.trim().toLowerCase() === normalized)) {
    return true;
  }
  return readRememberedSellerAccounts().includes(normalized);
}

export function hasCompletedOnboardingForContact(
  contact: string,
  snapshot: Pick<WorkspaceSnapshot, 'session' | 'teamMembers'>,
): boolean {
  const normalized = contact.trim().toLowerCase();
  if (!normalized) return false;
  if (
    readContactList(ONBOARDED_SELLERS_KEY).includes(normalized) ||
    readContactList(ONBOARDED_BUYERS_KEY).includes(normalized)
  ) {
    return true;
  }
  if (snapshot.teamMembers.some((member) => member.email.trim().toLowerCase() === normalized)) {
    return true;
  }
  return (
    snapshot.session.emailOrPhone.trim().toLowerCase() === normalized &&
    snapshot.session.onboardingCompleted
  );
}

export function deriveNameFromContact(contact: string): string {
  const trimmed = contact.trim();
  if (trimmed.includes('@')) {
    const local = trimmed.split('@')[0] ?? '';
    const cleaned = local
      .replace(/[._-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    if (cleaned) return cleaned;
  }
  return 'HunchLabs Member';
}

export function isValidContact(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  const digits = trimmed.replace(/\D/g, '');
  const isIndianPhone = digits.length === 10 || (digits.length === 12 && digits.startsWith('91'));
  return isEmail || isIndianPhone;
}
