import { describe, expect, it } from 'vitest';

import { advanceAvailabilitySchema, advanceRequestSchema } from '../../src/index.js';

const request = {
  id: '7d1f3f43-5a0b-4c38-9d48-0d6f0c2f1a10',
  batchId: '2b6f1e7a-9c51-4f0a-8a63-5d1a2f3b4c5d',
  supplierName: 'Millet Mills',
  supplierGstin: '29ABCDE1234F1Z5',
  poAmountMinor: 50_000,
  requestedAmountMinor: 30_000,
  approvedAmountMinor: null,
  status: 'SUBMITTED',
  payoutId: '7d1f3f43-5a0b-4c38-9d48-0d6f0c2f1a10',
  spendProofDueAt: null,
  createdAt: '2026-12-24T14:40:00.000Z',
};

describe('production advance views', () => {
  it('carries the planned release, and still parses a response without it', () => {
    expect(advanceRequestSchema.parse({ ...request, releaseAmountMinor: 22_140 }).releaseAmountMinor).toBe(22_140);
    expect(advanceRequestSchema.parse(request).releaseAmountMinor).toBeUndefined();
    expect(advanceRequestSchema.safeParse({ ...request, releaseAmountMinor: -1 }).success).toBe(false);
  });

  it('lists whole shares and their total', () => {
    const view = { advanceBps: 3000, shareAmountsMinor: [14_340, 22_140], availableMinor: 36_480 };
    expect(advanceAvailabilitySchema.parse(view)).toEqual(view);
    expect(advanceAvailabilitySchema.safeParse({ ...view, shareAmountsMinor: [0] }).success).toBe(false);
    expect(advanceAvailabilitySchema.safeParse({ ...view, advanceBps: 10_001 }).success).toBe(false);
  });
});
