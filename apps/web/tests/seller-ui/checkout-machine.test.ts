import { describe, expect, it } from 'vitest';
import type { CheckoutQuoteDto } from '@hunchlabs/contracts';
import { normaliseCheckoutResponse } from '@hunchlabs/api-client';
import { checkoutAttributionTouch } from '@/components/buyer/checkout/attribution';
import {
  canContinueFromSelect,
  canPay,
  checkoutReducer,
  classifyPreorderStatus,
  estimateCart,
  initialCheckoutState,
  screenForStep,
  selectedItems,
  selectionProblems,
  type CheckoutEvent,
  type CheckoutState,
} from '@/components/buyer/checkout/machine';
import { ADDRESS_ID, BATCH, TIER_SINGLE, TIER_TEN, serviceable } from './fixtures';

function run(events: CheckoutEvent[], from: CheckoutState = initialCheckoutState): CheckoutState {
  return events.reduce(checkoutReducer, from);
}

const QUOTE: CheckoutQuoteDto = {
  itemsSubtotalMinor: 9800,
  deliveryFeeMinor: 6000,
  includedGstMinor: 467,
  totalMinor: 15_800,
  units: 2,
  deliveryZoneCode: 'SOUTH',
  termsVersionId: BATCH.termsVersionId,
  termsChecksumSha256: 'b'.repeat(64),
};

const CHOSEN: CheckoutEvent[] = [
  { type: 'SET_QUANTITY', tierId: TIER_SINGLE, quantity: 2 },
  { type: 'SET_PINCODE', pincode: '600 001' },
  { type: 'SERVICEABILITY_RESULT', result: serviceable('600001') },
];

const AT_REVIEW: CheckoutEvent[] = [
  ...CHOSEN,
  { type: 'CONTINUE', signedIn: true, phoneVerified: true },
  { type: 'ADDRESS_SELECTED', addressId: ADDRESS_ID, pincode: '600001' },
];

describe('checkout machine: screen 1 (choose)', () => {
  it('shows the full price with delivery once the PIN is checked', () => {
    const chosen = run(CHOSEN.slice(0, 1));
    expect(estimateCart(BATCH, chosen)).toEqual({ itemsSubtotalMinor: 9800, deliveryFeeMinor: null, totalMinor: null, items: 2, units: 2 });
    const checked = run(CHOSEN);
    expect(checked.pincode).toBe('600001');
    expect(estimateCart(BATCH, checked)).toMatchObject({ deliveryFeeMinor: 6000, totalMinor: 15_800 });
    expect(canContinueFromSelect(BATCH, checked)).toBe(true);
  });

  it('ignores a serviceability answer for a PIN that has since changed', () => {
    const state = run([{ type: 'SET_PINCODE', pincode: '560001' }, { type: 'SERVICEABILITY_RESULT', result: serviceable('600001') }]);
    expect(state.serviceability).toBeNull();
  });

  it('blocks per-buyer limits, tier caps and the ₹10,000 cap (delivery included)', () => {
    const tooMany = run([{ type: 'SET_QUANTITY', tierId: TIER_SINGLE, quantity: 11 }]);
    expect(selectionProblems(BATCH, tooMany)).toContainEqual({ code: 'TIER_LIMIT', tierId: TIER_SINGLE, max: 10 });
    const capped = run([{ type: 'SET_QUANTITY', tierId: TIER_TEN, quantity: 3 }]);
    expect(selectionProblems(BATCH, capped)).toContainEqual({ code: 'TIER_STOCK', tierId: TIER_TEN, max: 2 });
    // Items ₹1,372 + ₹5,000 delivery = ₹6,372: under the cap. With ₹9,000 delivery it is over.
    const nearCap = run([
      { type: 'SET_QUANTITY', tierId: TIER_TEN, quantity: 2 },
      { type: 'SET_QUANTITY', tierId: TIER_SINGLE, quantity: 10 },
      { type: 'SET_PINCODE', pincode: '600001' },
      { type: 'SERVICEABILITY_RESULT', result: serviceable('600001', 500_000) },
    ]);
    expect(selectionProblems(BATCH, nearCap)).toEqual([]);
    const overCap = { ...nearCap, serviceability: serviceable('600001', 900_000) };
    expect(selectionProblems(BATCH, overCap)).toContainEqual({ code: 'PREORDER_CAP', capMinor: 1_000_000 });
    expect(canContinueFromSelect(BATCH, overCap)).toBe(false);
    expect(selectionProblems(BATCH, initialCheckoutState)).toEqual([{ code: 'NOTHING_SELECTED' }]);
  });

  it('keeps chosen lines in tier order for the API', () => {
    const state = run([
      { type: 'SET_QUANTITY', tierId: TIER_TEN, quantity: 1 },
      { type: 'SET_QUANTITY', tierId: TIER_SINGLE, quantity: 2 },
    ]);
    expect(selectedItems(state, BATCH.tiers.map((tier) => tier.id))).toEqual([
      { tierId: TIER_SINGLE, quantity: 2 },
      { tierId: TIER_TEN, quantity: 1 },
    ]);
    expect(selectedItems(run([{ type: 'SET_QUANTITY', tierId: TIER_TEN, quantity: 0 }], state))).toEqual([{ tierId: TIER_SINGLE, quantity: 2 }]);
  });
});

describe('checkout machine: screens 2 and 3', () => {
  it('asks for phone OTP only when needed', () => {
    expect(run([...CHOSEN, { type: 'CONTINUE', signedIn: false, phoneVerified: false }]).step).toBe('identify');
    expect(run([...CHOSEN, { type: 'CONTINUE', signedIn: true, phoneVerified: false }]).step).toBe('identify');
    expect(run([...CHOSEN, { type: 'CONTINUE', signedIn: true, phoneVerified: true }]).step).toBe('address');
    expect(run([...CHOSEN, { type: 'CONTINUE', signedIn: false, phoneVerified: false }, { type: 'IDENTIFIED' }]).step).toBe('address');
    expect(screenForStep('identify')).toBe('details');
    expect(screenForStep('confirming')).toBe('pay');
  });

  it('never pre-ticks consent and needs a fresh quote and attempt key to pay', () => {
    const review = run(AT_REVIEW);
    expect(review.step).toBe('review');
    expect(review.termsAccepted).toBe(false);
    expect(review.publicDisplayConsent).toBe(false);
    expect(canPay(review)).toBe(false);
    const quoted = run([{ type: 'QUOTE_RECEIVED', quote: QUOTE, attemptKey: 'attempt-1' }], review);
    expect(canPay(quoted)).toBe(false);
    const agreed = run([{ type: 'SET_TERMS_ACCEPTED', value: true }], quoted);
    expect(canPay(agreed)).toBe(true);
  });

  it('keeps the attempt key across identical re-quotes and replaces it when the total changes', () => {
    const quoted = run([...AT_REVIEW, { type: 'QUOTE_RECEIVED', quote: QUOTE, attemptKey: 'attempt-1' }]);
    expect(run([{ type: 'QUOTE_RECEIVED', quote: QUOTE, attemptKey: 'attempt-2' }], quoted).attemptKey).toBe('attempt-1');
    const changed = run([{ type: 'QUOTE_RECEIVED', quote: { ...QUOTE, totalMinor: 16_000 }, attemptKey: 'attempt-2' }], quoted);
    expect(changed.attemptKey).toBe('attempt-2');
    expect(changed.notice?.code).toBe('TOTAL_MISMATCH');
  });

  it('routes API errors to the screen that can fix them', () => {
    const quoted = run([...AT_REVIEW, { type: 'QUOTE_RECEIVED', quote: QUOTE, attemptKey: 'attempt-1' }, { type: 'SET_TERMS_ACCEPTED', value: true }]);
    const mismatch = run([{ type: 'API_ERROR', code: 'TOTAL_MISMATCH', message: 'x' }], quoted);
    expect(mismatch).toMatchObject({ step: 'review', quote: null, termsAccepted: false });
    expect(run([{ type: 'API_ERROR', code: 'TERMS_VERSION_MISMATCH', message: 'x' }], quoted)).toMatchObject({ step: 'select', attemptKey: null });
    expect(run([{ type: 'API_ERROR', code: 'NOT_DELIVERABLE', message: 'x' }], quoted).step).toBe('address');
    expect(run([{ type: 'API_ERROR', code: 'SOLD_OUT', message: 'Sold out' }], quoted).step).toBe('select');
    expect(run([{ type: 'API_ERROR', code: 'BATCH_CLOSED', message: 'x' }], quoted).step).toBe('closed');
    expect(run([{ type: 'API_ERROR', code: 'UNAUTHORIZED', message: 'x' }], quoted).step).toBe('identify');
    expect(run([{ type: 'API_ERROR', code: 'SERVICE_UNAVAILABLE', message: 'Try again' }], quoted)).toMatchObject({ step: 'review', notice: { tone: 'error' } });
  });

  it('pays, waits for the webhook and ends confirmed or failed', () => {
    const payment = { provider: 'fake', providerOrderId: 'order_1', amountMinor: 15_800, currency: 'INR', keyId: null, description: null, receipt: null, prefill: {}, expiresAt: null };
    const ready = run([...AT_REVIEW, { type: 'QUOTE_RECEIVED', quote: QUOTE, attemptKey: 'attempt-1' }, { type: 'SET_TERMS_ACCEPTED', value: true }]);
    const paying = run([{ type: 'PREORDER_CREATED', preorderId: 'p1', payment, reservationExpiresAt: '2027-01-10T00:15:00.000Z' }], ready);
    expect(paying.step).toBe('paying');
    expect(run([{ type: 'PAYMENT_DISMISSED' }], paying)).toMatchObject({ step: 'paying', notice: { tone: 'info' } });
    const confirming = run([{ type: 'PAYMENT_SUBMITTED' }], paying);
    expect(confirming.step).toBe('confirming');
    expect(run([{ type: 'PREORDER_STATUS', status: 'PENDING_PAYMENT' }], confirming).step).toBe('confirming');
    expect(run([{ type: 'PREORDER_STATUS', status: 'CONFIRMED' }], confirming).step).toBe('confirmed');
    const failed = run([{ type: 'PREORDER_STATUS', status: 'PAYMENT_FAILED' }], confirming);
    expect(failed.step).toBe('failed');
    // Retrying starts a new attempt: new quote, new key, consent asked again.
    expect(run([{ type: 'BACK' }], failed)).toMatchObject({ step: 'review', quote: null, attemptKey: null, termsAccepted: false, preorderId: null });
  });

  it('treats a reservation without payment as final for reserve-then-pay batches', () => {
    expect(classifyPreorderStatus('RESERVED', true)).toBe('confirmed');
    expect(classifyPreorderStatus('RESERVED', false)).toBe('pending');
    expect(classifyPreorderStatus('EXPIRED')).toBe('failed');
  });
});

describe('payment response and attribution', () => {
  it('normalises both provider payload shapes', () => {
    const preorder = { id: 'p1' };
    const slim = normaliseCheckoutResponse({ preorder, payment: { provider: 'fake', providerOrderId: 'order_1', amountMinor: 15_800, currency: 'INR' } });
    expect(slim.payment).toMatchObject({ provider: 'fake', providerOrderId: 'order_1', amountMinor: 15_800, keyId: null });
    const full = normaliseCheckoutResponse({
      preorder,
      providerCheckout: { provider: 'razorpay', providerOrderId: 'order_2', amountMinor: 100, currency: 'INR', keyId: 'rzp_test_x', expiresAt: '2027-01-10T00:15:00.000Z' },
      reservationExpiresAt: null,
    });
    expect(full.payment?.keyId).toBe('rzp_test_x');
    expect(full.reservationExpiresAt).toBe('2027-01-10T00:15:00.000Z');
    expect(normaliseCheckoutResponse({ preorder, providerCheckout: null }).payment).toBeNull();
  });

  it('sends only a valid last touch, never an invented one', () => {
    expect(checkoutAttributionTouch(undefined)).toBeUndefined();
    expect(checkoutAttributionTouch({})).toBeUndefined();
    const last = { utmSource: 'instagram', channel: 'instagram' as const, landingPath: '/b/Ab12Cd34', seenAt: '2027-01-09T10:00:00.000Z' };
    expect(checkoutAttributionTouch({ firstTouch: { utmSource: 'google' }, lastTouch: last })).toEqual(last);
    expect(checkoutAttributionTouch({ firstTouch: { utmSource: 'google' } })).toEqual({ utmSource: 'google' });
    expect(checkoutAttributionTouch({ lastTouch: { landingPath: '/b/x?utm_source=y' } })).toBeUndefined();
  });
});
