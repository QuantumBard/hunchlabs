import { describe, expect, it } from 'vitest';

import { AnalyticsValidationError, assertNoPii, findPii, piiReason, validateContext } from '../src/index.js';

describe('piiReason', () => {
  it.each([
    ['priya@example.com', 'email'],
    ['9876543210', 'phone'],
    ['+919876543210', 'phone'],
    ['98765 43210', 'phone'],
    ['+91-98765-43210', 'phone'],
    ['+44 20 7946 0958', 'phone'],
    ['123456789012', 'phone'],
    ['29ABCDE1234F1Z5', 'GSTIN'],
    ['ABCDE1234F', 'PAN'],
    ['560001', 'pincode'],
    ['x'.repeat(65), 'free text'],
    ['Flat 4, MG Road', 'free text'],
  ])('flags %s (%s)', (value, kind) => {
    expect(piiReason(value)).toMatch(new RegExp(kind, 'i'));
  });

  it.each(['0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a', 'tos-2026-12', '2026-12-24', 'cohort-2027-01-15', '25k-1L', '>3L', 'home', 'AB12CD34'])(
    'allows %s',
    (value) => {
      expect(piiReason(value)).toBeNull();
    },
  );
});

describe('findPii / assertNoPii', () => {
  it('scans nested objects and arrays, keys and values', () => {
    const violations = findPii({ ok: 'home', nested: { contactPhone: 'x', list: ['fine', 'a@b.in'] } });
    expect(violations.map((v) => v.path)).toEqual(['nested.contactPhone', 'nested.list[1]']);
  });

  it('throws a typed error', () => {
    expect(() => assertNoPii({ note: 'call me' })).toThrow(AnalyticsValidationError);
    expect(() => assertNoPii({ batchId: '0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a' })).not.toThrow();
  });
});

describe('validateContext', () => {
  it('accepts the declared pseudonymous context', () => {
    expect(
      validateContext({
        anonymousId: '0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a',
        actorRole: 'anonymous',
        refType: 'seller_share',
        channel: 'whatsapp',
        utmSource: 'instagram',
        deviceType: 'mobile',
      }),
    ).toEqual([]);
  });

  it('rejects undeclared keys, bad enums and PII values', () => {
    expect(validateContext({ email: 'a@b.in' } as never).length).toBeGreaterThan(0);
    expect(validateContext({ channel: 'telegram' } as never)).toHaveLength(1);
    expect(validateContext({ utmCampaign: '9876543210' }).length).toBeGreaterThan(0);
    expect(validateContext({ utmCampaign: 'diwali sale' }).length).toBeGreaterThan(0);
  });
});
