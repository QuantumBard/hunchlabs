import { describe, expect, it } from 'vitest';
import {
  batchCancellationRequiresRefund,
  batchFundedBlockers,
  batchPublishBlockers,
  canBuyerCancelPreorder,
  payoutReleaseBlockers,
  preorderBuyerCancelBlockers,
  productArchiveBlockers,
  refundRetryAllowed,
  sellerResubmissionBlockers,
} from '../src/index.js';

const now = new Date('2027-02-10T10:00:00Z');
const closeAt = new Date('2027-02-28T18:29:59Z');

describe('batchPublishBlockers', () => {
  const ok = {
    batchStatus: 'APPROVED',
    sellerVerificationStatus: 'VERIFIED',
    linkedAccountStatus: 'ACTIVATED',
    productStatus: 'APPROVED',
    termsStatus: 'PUBLISHED',
    paymentMode: 'HELD_UPFRONT',
  } as const;

  it('allows a fully ready batch', () => {
    expect(batchPublishBlockers(ok)).toEqual([]);
  });
  it('lists every blocker', () => {
    expect(
      batchPublishBlockers({
        batchStatus: 'IN_REVIEW',
        sellerVerificationStatus: 'SUSPENDED',
        linkedAccountStatus: 'UNDER_REVIEW',
        productStatus: 'CHANGES_REQUESTED',
        termsStatus: 'DRAFT',
        paymentMode: 'HELD_UPFRONT',
        sellerRiskHold: true,
        liveBatchCount: 1,
        maxLiveBatches: 1,
      }),
    ).toEqual([
      'BATCH_NOT_APPROVED',
      'SELLER_NOT_VERIFIED',
      'LINKED_ACCOUNT_NOT_ACTIVATED',
      'PRODUCT_NOT_APPROVED',
      'TERMS_NOT_PUBLISHED',
      'SELLER_RISK_HOLD',
      'SELLER_LIVE_BATCH_LIMIT',
    ]);
  });
  it('does not need a linked account for RESERVE_THEN_PAY', () => {
    expect(batchPublishBlockers({ ...ok, linkedAccountStatus: null, paymentMode: 'RESERVE_THEN_PAY' })).toEqual([]);
    expect(batchPublishBlockers({ ...ok, linkedAccountStatus: null })).toEqual(['LINKED_ACCOUNT_NOT_ACTIVATED']);
  });
});

describe('batchFundedBlockers', () => {
  it('requires target, reviewed signals and no pending payments in grace', () => {
    expect(
      batchFundedBlockers({
        committedCapitalMinor: 100n,
        targetCapitalMinor: 100n,
        openReviewSignals: [],
        pendingPaymentsWithinGrace: 0,
      }),
    ).toEqual([]);
    expect(
      batchFundedBlockers({
        committedCapitalMinor: 99n,
        targetCapitalMinor: 100n,
        openReviewSignals: ['CONCENTRATION', 'LATE_SURGE', 'ADDRESS_CLUSTER'],
        pendingPaymentsWithinGrace: 2,
      }),
    ).toEqual(['BELOW_TARGET', 'CONCENTRATION_REVIEW_OPEN', 'LATE_SURGE_REVIEW_OPEN', 'PAYMENTS_PENDING_IN_GRACE']);
  });
});

describe('batch cancellation and product archive', () => {
  it('requires refunds only after money may exist', () => {
    expect(batchCancellationRequiresRefund({ cancelledFrom: 'SCHEDULED', paidPreorderCount: 0 })).toBe(false);
    expect(batchCancellationRequiresRefund({ cancelledFrom: 'LIVE', paidPreorderCount: 0 })).toBe(false);
    expect(batchCancellationRequiresRefund({ cancelledFrom: 'FUNDED', paidPreorderCount: 3 })).toBe(true);
  });
  it('blocks archiving while a batch is active', () => {
    expect(productArchiveBlockers({ productStatus: 'APPROVED', batchStatuses: ['SETTLED', 'REFUNDED', 'CANCELLED'] })).toEqual([]);
    expect(productArchiveBlockers({ productStatus: 'APPROVED', batchStatuses: ['LIVE'] })).toEqual(['ACTIVE_BATCH_EXISTS']);
    expect(productArchiveBlockers({ productStatus: 'DRAFT', batchStatuses: [] })).toEqual(['PRODUCT_NOT_APPROVED']);
  });
});

describe('seller resubmission', () => {
  it('enforces the 30-day cooldown unless an admin re-opens', () => {
    const rejectedAt = new Date('2027-02-01T00:00:00Z');
    expect(sellerResubmissionBlockers({ status: 'REJECTED', rejectedAt, now })).toEqual(['RESUBMISSION_COOLDOWN']);
    expect(sellerResubmissionBlockers({ status: 'REJECTED', rejectedAt, now, adminReopened: true })).toEqual([]);
    expect(
      sellerResubmissionBlockers({ status: 'REJECTED', rejectedAt, now: new Date('2027-03-03T00:00:00Z') }),
    ).toEqual([]);
    expect(sellerResubmissionBlockers({ status: 'VERIFIED', rejectedAt: null, now })).toEqual(['NOT_REJECTED']);
  });
});

describe('buyer cancellation (§5.5)', () => {
  it('allows CONFIRMED pre-orders in LIVE/PAUSED/CLOSING before closeAt', () => {
    for (const batchStatus of ['LIVE', 'PAUSED', 'CLOSING'] as const) {
      expect(canBuyerCancelPreorder({ preorderStatus: 'CONFIRMED', batchStatus, now, closeAt })).toBe(true);
    }
    expect(canBuyerCancelPreorder({ preorderStatus: 'RESERVED', batchStatus: 'LIVE', now, closeAt })).toBe(true);
  });
  it('refuses after close, after FUNDED or for unpaid states', () => {
    expect(preorderBuyerCancelBlockers({ preorderStatus: 'CONFIRMED', batchStatus: 'LIVE', now: closeAt, closeAt })).toEqual(['BATCH_CLOSED']);
    expect(preorderBuyerCancelBlockers({ preorderStatus: 'LOCKED', batchStatus: 'FUNDED', now, closeAt })).toEqual([
      'PREORDER_NOT_CANCELLABLE',
      'BATCH_NOT_CANCELLABLE',
    ]);
    expect(canBuyerCancelPreorder({ preorderStatus: 'PENDING_PAYMENT', batchStatus: 'LIVE', now, closeAt })).toBe(false);
  });
});

describe('payoutReleaseBlockers (I-6)', () => {
  const ready = {
    payoutType: 'DISPATCH_RELEASE',
    batchStatus: 'DISPATCHING',
    advanceBps: 0,
    sellerTier: 'NEW',
    requestedById: 'finance-1',
    approvedById: 'finance-2',
    payoutAccountStatus: 'VERIFIED',
    payoutAccountCoolingOffUntil: null,
    linkedAccountStatus: 'ACTIVATED',
    sellerRiskHold: false,
    batchRiskHold: false,
    now,
  } as const;

  it('allows a dispatch release with all conditions met', () => {
    expect(payoutReleaseBlockers(ready)).toEqual([]);
    expect(payoutReleaseBlockers({ ...ready, batchStatus: 'DELIVERED' })).toEqual([]);
    expect(payoutReleaseBlockers({ ...ready, requestedById: null })).toEqual([]);
  });
  it('blocks before DISPATCHING and on maker-checker, account and risk failures', () => {
    expect(
      payoutReleaseBlockers({
        ...ready,
        batchStatus: 'IN_PRODUCTION',
        approvedById: 'finance-1',
        payoutAccountStatus: 'NAME_MISMATCH_REVIEW',
        payoutAccountCoolingOffUntil: new Date(now.getTime() + 1),
        linkedAccountStatus: 'SUSPENDED',
        sellerRiskHold: true,
        batchRiskHold: true,
      }),
    ).toEqual([
      'BATCH_NOT_DISPATCHING',
      'MAKER_CHECKER_VIOLATION',
      'PAYOUT_ACCOUNT_NOT_VERIFIED',
      'PAYOUT_ACCOUNT_COOLING_OFF',
      'LINKED_ACCOUNT_NOT_ACTIVATED',
      'SELLER_RISK_HOLD',
      'BATCH_RISK_HOLD',
    ]);
    expect(payoutReleaseBlockers({ ...ready, approvedById: null })).toEqual(['APPROVAL_MISSING']);
  });
  it('gates the production advance on FUNDED, terms, tier and PO', () => {
    const advance = { ...ready, payoutType: 'PRODUCTION_ADVANCE', batchStatus: 'FUNDED', advanceBps: 3000, supplierPoVerified: true } as const;
    expect(payoutReleaseBlockers(advance)).toEqual([]);
    expect(payoutReleaseBlockers({ ...advance, advanceBps: 5000 })).toEqual(['ADVANCE_NOT_ALLOWED_FOR_TIER']);
    expect(payoutReleaseBlockers({ ...advance, advanceBps: 0 })).toEqual(['ADVANCE_NOT_IN_TERMS']);
    expect(payoutReleaseBlockers({ ...advance, supplierPoVerified: false, batchStatus: 'LIVE' })).toEqual([
      'BATCH_NOT_FUNDED',
      'SUPPLIER_PO_NOT_VERIFIED',
    ]);
  });
  it('releases the holdback only from DELIVERED', () => {
    expect(payoutReleaseBlockers({ ...ready, payoutType: 'HOLDBACK_RELEASE', batchStatus: 'DISPATCHED' })).toEqual(['BATCH_NOT_DELIVERED']);
    expect(payoutReleaseBlockers({ ...ready, payoutType: 'HOLDBACK_RELEASE', batchStatus: 'DELIVERED' })).toEqual([]);
  });
});

describe('refundRetryAllowed', () => {
  it('allows up to 3 attempts', () => {
    expect(refundRetryAllowed(2)).toBe(true);
    expect(refundRetryAllowed(3)).toBe(false);
  });
});
