import { describe, expect, it } from 'vitest';

import {
  deriveInvitationToken,
  hashInvitationToken,
  InvitationTokens,
  invitationTokenKey,
  isWellFormedInvitationToken,
} from '../../../src/modules/identity/team/invitation-token';
import { SlidingWindowLimiter } from '../../../src/modules/identity/team/sliding-window-limiter';

/**
 * Shared vector: the worker's team-invitation-email processor must derive the same token
 * (apps/worker/test/team-invitation-email.test.ts pins the same values).
 */
const VECTOR = {
  encryptionKey: 'test-encryption-key-test-encryption-key',
  invitationId: '3f0c7d2e-8b1a-4c5d-9e6f-0a1b2c3d4e5f',
  token1: '2Fr6LclX-AzOMUmdxBY1mZ-bsNruqUtsJy7l5hXZjsw',
  hash1: '91dcb29b458ca7ea11f658cf66ac687018dbf641fa908220a027fd0cdbc4eccb',
  token2: '5H4N5I2zvcZIWrzcuOIBoHC_4VWseedP97vAKARZJQU',
};

describe('invitation tokens', () => {
  it('derives the pinned token and stores only its SHA-256', () => {
    const key = invitationTokenKey(VECTOR.encryptionKey);
    expect(deriveInvitationToken(key, VECTOR.invitationId, 1)).toBe(VECTOR.token1);
    expect(hashInvitationToken(VECTOR.token1)).toBe(VECTOR.hash1);
    expect(new InvitationTokens({ ENCRYPTION_KEY: VECTOR.encryptionKey }).issue(VECTOR.invitationId, 1)).toEqual({
      token: VECTOR.token1,
      tokenHash: VECTOR.hash1,
    });
  });

  it('rotates on resend (sendCount) and is case-insensitive on the id', () => {
    const key = invitationTokenKey(VECTOR.encryptionKey);
    expect(deriveInvitationToken(key, VECTOR.invitationId, 2)).toBe(VECTOR.token2);
    expect(deriveInvitationToken(key, VECTOR.invitationId.toUpperCase(), 1)).toBe(VECTOR.token1);
    expect(deriveInvitationToken(invitationTokenKey('another-encryption-key-another-key'), VECTOR.invitationId, 1)).not.toBe(VECTOR.token1);
  });

  it('checks the token shape before any lookup', () => {
    expect(isWellFormedInvitationToken(VECTOR.token1)).toBe(true);
    expect(isWellFormedInvitationToken(`${VECTOR.token1}=`)).toBe(false);
    expect(isWellFormedInvitationToken('short')).toBe(false);
  });
});

describe('sliding-window limiter (invitation preview)', () => {
  it('allows the limit within the window, then reports when to retry', () => {
    const limiter = new SlidingWindowLimiter(3, 600_000);
    const t = 1_000_000;
    expect([0, 1, 2].map((i) => limiter.consume('ip', t + i).allowed)).toEqual([true, true, true]);
    expect(limiter.consume('ip', t + 10)).toEqual({ allowed: false, retryAfterSec: 600 });
    expect(limiter.consume('other', t + 10).allowed).toBe(true);
    expect(limiter.consume('ip', t + 600_001).allowed).toBe(true);
  });
});
