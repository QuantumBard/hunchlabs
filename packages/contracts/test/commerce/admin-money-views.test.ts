import { describe, expect, it } from 'vitest';
import { adminPayoutDetailSchema, adminRefundDetailSchema } from '../../src/commerce.js';
import { ID, NOW } from './fixtures.js';

const payout = {
  id: ID.a,
  organisationId: ID.c,
  batchId: ID.b,
  type: 'PRODUCTION_ADVANCE',
  grossMinor: 5_000_000,
  commissionMinor: 0,
  gstOnCommissionMinor: 0,
  tcsMinor: 0,
  tdsMinor: 0,
  adjustmentsMinor: 0,
  netMinor: 5_000_000,
  status: 'AWAITING_APPROVAL',
  scheduledFor: null,
  requestedById: ID.d,
  approvedById: null,
  approvedAt: null,
  releasedAt: null,
  createdAt: NOW,
};

describe('admin money detail views', () => {
  it('a payout detail carries the supplier PO and its verifier', () => {
    const detail = { ...payout, poVerifiedById: ID.a, poVerifiedAt: NOW, supplierName: 'Millet Mills', supplierGstin: null, supplierPoAmountMinor: 5_000_000, poAssetIds: [ID.b] };
    expect(adminPayoutDetailSchema.safeParse(detail).success).toBe(true);
    expect(adminPayoutDetailSchema.safeParse({ ...detail, poVerifiedById: undefined }).success).toBe(false);
    expect(adminPayoutDetailSchema.safeParse({ ...detail, poVerifiedById: null, poVerifiedAt: null, poAssetIds: [] }).success).toBe(true);
  });

  it('a refund detail carries the recorded manual payment, or null', () => {
    const extension = adminRefundDetailSchema.pick({ manualPayment: true });
    expect(extension.safeParse({ manualPayment: null }).success).toBe(true);
    expect(extension.safeParse({ manualPayment: { bankReference: 'UTR998877', recordedById: ID.a, recordedAt: NOW } }).success).toBe(true);
    expect(extension.safeParse({ manualPayment: { bankReference: 'UTR998877', recordedById: 'not-a-uuid', recordedAt: NOW } }).success).toBe(false);
  });
});
