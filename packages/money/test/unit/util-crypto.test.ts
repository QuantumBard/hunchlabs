import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  addBusinessDays,
  FieldDecryptor,
  financialYearLabel,
  hmacSha256Hex,
  istDayBounds,
  istPeriod,
  maskName,
  maskPhone,
  MockNotificationAdapter,
  PayloadCipher,
  REFUND_PROMISE_SENTENCE,
  BUYER_TEMPLATES,
  SignedTokenIssuer,
  toNumberMinor,
} from '../../src/index.js';

const KEY = 'test-encryption-key-test-encryption-key';

describe('time and document helpers (IST)', () => {
  it('financial year and period labels follow IST', () => {
    expect(financialYearLabel(new Date('2026-12-24T10:00:00Z'))).toBe('26-27');
    expect(financialYearLabel(new Date('2027-03-31T18:29:59Z'))).toBe('26-27');
    expect(financialYearLabel(new Date('2027-03-31T18:30:00Z'))).toBe('27-28');
    expect(istPeriod(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01');
  });

  it('business days skip IST weekends', () => {
    // Thu 24 Dec 2026 + 5 business days = Thu 31 Dec 2026.
    expect(addBusinessDays(new Date('2026-12-24T10:00:00Z'), 5).toISOString()).toBe('2026-12-31T10:00:00.000Z');
    // Fri + 1 = Mon.
    expect(addBusinessDays(new Date('2026-12-25T10:00:00Z'), 1).toISOString()).toBe('2026-12-28T10:00:00.000Z');
  });

  it('reconciliation days are IST calendar days', () => {
    const { start, end } = istDayBounds('2026-12-24');
    expect(start.toISOString()).toBe('2026-12-23T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-24T18:30:00.000Z');
    expect(() => istDayBounds('24-12-2026')).toThrow();
  });

  it('masks PII for seller and ops views', () => {
    expect(maskName('Asha Kulkarni')).toBe('Asha K.');
    expect(maskName(null)).toBe('Buyer');
    expect(maskPhone('+919876543210')).toBe('+9198•••••210');
    expect(() => toNumberMinor(2n ** 60n)).toThrow();
  });
});

describe('crypto', () => {
  it('payload cipher round-trips and rejects tampering', () => {
    const cipher = new PayloadCipher(KEY);
    const blob = cipher.encrypt(Buffer.from('{"event":"payment.captured"}'));
    expect(cipher.decryptText(blob)).toBe('{"event":"payment.captured"}');
    const tampered = Buffer.from(blob);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    expect(() => cipher.decrypt(tampered)).toThrow();
    expect(() => new PayloadCipher('another-key-another-key-another-key').decrypt(blob)).toThrow();
  });

  it('download tokens expire and cannot be forged', () => {
    const issuer = new SignedTokenIssuer(KEY);
    const now = new Date('2026-12-24T10:00:00Z');
    const { token } = issuer.issue({ m: 'manifest', p: 1 }, 900, now);
    expect(issuer.verify(token, now)).toMatchObject({ m: 'manifest', p: 1 });
    expect(issuer.verify(token, new Date(now.getTime() + 901_000))).toBeNull();
    const [body] = token.split('.');
    expect(issuer.verify(`${body}.${hmacSha256Hex('wrong', body ?? '')}`, now)).toBeNull();
  });

  it('reads seller field ciphertexts written with the documented layout (Plan 02 §8.5)', () => {
    const key = Buffer.from(hkdfSync('sha256', KEY, 'hunchlabs', 'hunchlabs/field-encryption/v1', 32));
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('payout-account:org-1', 'utf8'));
    const ct = Buffer.concat([cipher.update('123456789012', 'utf8'), cipher.final()]);
    const blob = new Uint8Array(Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ct]));
    const fields = new FieldDecryptor(KEY);
    expect(fields.decrypt(blob, 'payout-account:org-1')).toBe('123456789012');
    expect(() => fields.decrypt(blob, 'payout-account:org-2')).toThrow();
  });
});

describe('buyer notifications', () => {
  it('carries the D-11 refund sentence verbatim and no forbidden wording', () => {
    expect(REFUND_PROMISE_SENTENCE).toBe(
      "If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days.",
    );
    const input = { preorderNumber: 'HL-PO-26-123456789', productTitle: 'Millet crackers', amount: '₹490.00', cutoff: '2027-01-15', extra: {} };
    const banned = /assured batch capital|escrow|guarantee|invest|returns|within 7 days/i;
    for (const template of Object.values(BUYER_TEMPLATES)) {
      expect(template?.subject(input)).not.toMatch(banned);
      expect(template?.body(input)).not.toMatch(banned);
    }
    expect(BUYER_TEMPLATES['preorder.confirmed']?.body(input)).toContain('by 2027-01-15, we start a full refund');
  });

  it('mock adapter records messages and can fail on demand', async () => {
    const adapter = new MockNotificationAdapter();
    adapter.failNext = 1;
    const message = { channel: 'SMS' as const, to: '+919876543210', template: 't', subject: null, body: 'b', dedupeKey: 'k' };
    await expect(adapter.send(message)).rejects.toThrow();
    await adapter.send(message);
    expect(adapter.sent).toHaveLength(1);
  });
});
