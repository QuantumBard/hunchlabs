import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingVerification,
  formatIndianMobile,
  getPendingVerificationSnapshot,
  isCompleteOtp,
  markCodeResent,
  maskContact,
  parseContact,
  parsePendingVerification,
  PENDING_MAX_AGE_MS,
  readPendingVerification,
  RESEND_COOLDOWN_SEC,
  savePendingVerification,
  secondsUntilResend,
  subscribePendingVerification,
  verifyTypeFor,
  type PendingVerification,
} from '@/lib/auth-flow';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, String(value));
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  clear() {
    this.values.clear();
  }
}

const NOW = Date.UTC(2026, 11, 24, 10, 0, 0);

function pending(overrides: Partial<PendingVerification> = {}): PendingVerification {
  return { contact: '+919876543210', channel: 'sms', flow: 'signup', sentAt: NOW, ...overrides };
}

describe('parseContact', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['919876543210', '+919876543210'],
  ])('normalises Indian mobile %s', (input, value) => {
    expect(parseContact(input)).toEqual({ channel: 'sms', value, display: '+91 98765 43210' });
  });

  it('lower-cases email', () => {
    expect(parseContact('  Asha@Example.IN ')).toEqual({ channel: 'email', value: 'asha@example.in', display: 'asha@example.in' });
  });

  it.each(['', '   ', '12345', '5876543210', '+1 415 555 0100', 'asha@', 'not an email@'])('rejects %j', (input) => {
    expect(parseContact(input)).toBeNull();
  });
});

describe('display helpers', () => {
  it('formats and masks contacts', () => {
    expect(formatIndianMobile('919876543210')).toBe('+91 98765 43210');
    expect(maskContact('+919876543210')).toBe('+91 98•••••10');
    expect(maskContact('919876543210')).toBe('+91 98•••••10');
    expect(maskContact('asha@example.in')).toBe('a•••@example.in');
  });

  it('maps flows to Supabase verify types', () => {
    expect(verifyTypeFor('signin', 'sms')).toBe('sms');
    expect(verifyTypeFor('signup', 'email')).toBe('email');
    expect(verifyTypeFor('recover', 'email')).toBe('recovery');
    expect(verifyTypeFor('phone_change', 'sms')).toBe('phone_change');
    expect(verifyTypeFor('email_change', 'email')).toBe('email_change');
  });

  it('accepts only complete 6-digit codes', () => {
    expect(isCompleteOtp('123456')).toBe(true);
    expect(isCompleteOtp('12345')).toBe(false);
    expect(isCompleteOtp('1234567')).toBe(false);
    expect(isCompleteOtp('12345a')).toBe(false);
  });
});

describe('secondsUntilResend', () => {
  it('counts down the 60 s cooldown', () => {
    expect(RESEND_COOLDOWN_SEC).toBe(60);
    expect(secondsUntilResend(NOW, NOW)).toBe(60);
    expect(secondsUntilResend(NOW, NOW + 1_000)).toBe(59);
    expect(secondsUntilResend(NOW, NOW + 59_999)).toBe(1);
    expect(secondsUntilResend(NOW, NOW + 60_000)).toBe(0);
    expect(secondsUntilResend(NOW, NOW + 600_000)).toBe(0);
  });

  it('never exceeds the cooldown when the clock moves backwards', () => {
    expect(secondsUntilResend(NOW, NOW - 30_000)).toBe(60);
  });
});

describe('parsePendingVerification', () => {
  it('round-trips a valid record', () => {
    const record = pending({ consent: { ageConfirmed: true, marketing: { email: true } }, redirect: '/orders', intent: 'SELLER' });
    expect(parsePendingVerification(JSON.stringify(record), NOW)).toEqual(record);
  });

  it.each([
    ['null', null],
    ['not JSON', '{'],
    ['wrong channel', JSON.stringify({ ...pending(), channel: 'voice' })],
    ['unknown flow', JSON.stringify({ ...pending(), flow: 'magic' })],
    ['consent not ticked', JSON.stringify({ ...pending(), consent: { ageConfirmed: false } })],
    ['bad intent', JSON.stringify({ ...pending(), intent: 'ADMIN' })],
    ['missing sentAt', JSON.stringify({ contact: 'x', channel: 'sms', flow: 'signin' })],
  ])('rejects %s', (_label, raw) => {
    expect(parsePendingVerification(raw, NOW)).toBeNull();
  });

  it('expires after an hour', () => {
    const raw = JSON.stringify(pending({ sentAt: NOW - PENDING_MAX_AGE_MS - 1 }));
    expect(parsePendingVerification(raw, NOW)).toBeNull();
  });
});

describe('pending verification storage', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { sessionStorage: new MemoryStorage() });
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('saves, reads, marks a resend and clears', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePendingVerification(listener);
    savePendingVerification(pending());
    expect(readPendingVerification()).toEqual(pending());
    expect(getPendingVerificationSnapshot()).toEqual(pending());
    expect(getPendingVerificationSnapshot()).toBe(getPendingVerificationSnapshot());

    vi.setSystemTime(NOW + 61_000);
    expect(markCodeResent()?.sentAt).toBe(NOW + 61_000);
    expect(readPendingVerification()?.sentAt).toBe(NOW + 61_000);
    expect(secondsUntilResend(readPendingVerification()?.sentAt ?? 0)).toBe(60);

    clearPendingVerification();
    expect(readPendingVerification()).toBeNull();
    expect(getPendingVerificationSnapshot()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
  });

  it('is a no-op without storage (server)', () => {
    vi.unstubAllGlobals();
    expect(() => savePendingVerification(pending())).not.toThrow();
    expect(readPendingVerification()).toBeNull();
    expect(markCodeResent()).toBeNull();
  });
});
