import { randomUUID } from 'node:crypto';

import { inviteCodeSchema, referralCodeValueSchema } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import {
  CROCKFORD_ALPHABET,
  decodeWaitlistCode,
  encodeWaitlistCode,
  generateInviteCode,
  generateReferralCode,
  isWaitlistCode,
  maskEmail,
  maskPhone,
} from '../../../src/modules/growth/codes';

describe('waitlist share codes', () => {
  it('round-trips entry ids and stays inside the referral-code contract', () => {
    for (let i = 0; i < 200; i += 1) {
      const id = randomUUID();
      const code = encodeWaitlistCode(id);
      expect(code).toHaveLength(27);
      expect(isWaitlistCode(code)).toBe(true);
      expect(referralCodeValueSchema.parse(code)).toBe(code);
      expect(decodeWaitlistCode(code)).toBe(id);
      expect(decodeWaitlistCode(code.toLowerCase())).toBe(id);
    }
    expect(encodeWaitlistCode('00000000-0000-0000-0000-000000000000')).toBe(`W${'0'.repeat(26)}`);
    expect(encodeWaitlistCode('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe(`W7${'Z'.repeat(25)}`);
  });

  it('rejects malformed codes', () => {
    expect(decodeWaitlistCode('W123')).toBeNull();
    expect(decodeWaitlistCode(`W${'Z'.repeat(26)}`)).toBeNull(); // > 128 bits
    expect(decodeWaitlistCode(`W${'I'.repeat(26)}`)).toBeNull(); // not Crockford
    expect(decodeWaitlistCode(`X${'0'.repeat(26)}`)).toBeNull();
    expect(() => encodeWaitlistCode('not-a-uuid')).toThrow();
  });
});

describe('invite and referral codes', () => {
  it('invite codes match the redeem contract and use Crockford characters', () => {
    for (let i = 0; i < 100; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(/^HL-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
      expect(inviteCodeSchema.parse(code.toLowerCase())).toBe(code);
    }
  });

  it('referral codes are 8 characters, never mistaken for a waitlist code', () => {
    for (let i = 0; i < 100; i += 1) {
      const code = generateReferralCode();
      expect(code).toHaveLength(8);
      expect([...code].every((char) => CROCKFORD_ALPHABET.includes(char))).toBe(true);
      expect(isWaitlistCode(code)).toBe(false);
      expect(referralCodeValueSchema.parse(code)).toBe(code);
    }
  });

  it('uses the injected randomness', () => {
    expect(generateReferralCode(() => 0)).toBe('00000000');
    expect(generateInviteCode(() => 31)).toBe('HL-ZZZZZ-ZZZZZ');
  });
});

describe('masking', () => {
  it('masks contacts for staff surfaces', () => {
    expect(maskEmail('priya@gmail.com')).toBe('p***@g***.com');
    expect(maskEmail('a@b')).toBe('a***@b***');
    expect(maskEmail(null)).toBeNull();
    expect(maskPhone('+919876543210')).toBe('+9198******10');
    expect(maskPhone(null)).toBeNull();
  });
});
