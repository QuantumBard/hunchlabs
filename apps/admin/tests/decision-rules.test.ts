import {
  type AdminRefundDetailDto,
  approvePayoutSchema,
  createMfaResetRequestSchema,
  createRecoveryRequestSchema,
  manualApproveRefundSchema,
  manualCompleteRefundSchema,
  moderationDecisionSchema,
  rejectPayoutSchema,
  resolveGrievanceSchema,
  verifyPayoutPoSchema,
} from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { buildDecisionBody, type DecisionSpec, fieldVisible, manualRefundRecordBlock, reasonError, rupeesToMinor, validateDecision } from '@/lib/decisions/rules';
import {
  grievanceResolveSpec,
  manualRefundApproveSpec,
  manualRefundSpec,
  mfaResetRequestSpec,
  moderationDecisionSpec,
  payoutApproveSpec,
  payoutRejectSpec,
  payoutVerifyPoSpec,
  recoveryRequestSpec,
} from '@/lib/decisions/specs';

import { ids, viewer } from './fixtures';

const REASON = 'Checked against the uploaded quotation and label images';

const simple: DecisionSpec = { id: 's', title: 'Suspend', route: 'user.suspend', params: { userId: ids.bob }, submitLabel: 'Suspend', reasonField: 'reason', revalidate: '/users' };

describe('every decision needs a reason', () => {
  it('rejects empty, whitespace, short and over-long reasons', () => {
    expect(reasonError('')).toMatch(/required/);
    expect(reasonError('    ')).toMatch(/required/);
    expect(reasonError(undefined)).toMatch(/required/);
    expect(reasonError('too short')).toMatch(/at least 10/);
    expect(reasonError('x'.repeat(501))).toMatch(/under 500/);
    expect(reasonError(REASON)).toBeNull();
  });

  it('blocks submit without a reason, including forms whose route has no reason field', () => {
    expect(validateDecision(simple, { reason: '' })).toHaveProperty('reason');
    const noField: DecisionSpec = { ...simple, reasonField: null };
    expect(validateDecision(noField, { reason: '' })).toHaveProperty('reason');
    expect(validateDecision(manualRefundSpec(ids.request, 49_900, null), { reason: '' })).toHaveProperty('reason');
  });

  it('carries the reason in the contract field and never sends it when the contract has none', () => {
    expect(buildDecisionBody(simple, { reason: `  ${REASON}  ` })).toEqual({ reason: REASON });
    expect(JSON.stringify(buildDecisionBody({ ...simple, reasonField: null }, { reason: REASON }))).not.toContain(REASON);
    // The manual refund contract now takes an audited reason.
    const refund = manualRefundSpec(ids.request, 49_900, null);
    const body = buildDecisionBody(refund, { reason: REASON, 'destination.method': 'UPI', 'destination.vpa': 'buyer@okaxis', amountMinor: '499', bankReference: 'UTR123456', paidAt: '2026-12-24T10:00' });
    expect(body).toMatchObject({ reason: REASON });
  });

  it('refuses any submit while a maker-checker or state rule blocks the form', () => {
    expect(validateDecision({ ...simple, disabledReason: 'You raised this request.' }, { reason: REASON })).toEqual({ form: 'You raised this request.' });
  });
});

describe('conditional fields and body building', () => {
  const kase = { id: ids.request, status: 'OPEN' as const, subjectType: 'PRODUCT' as const, checklist: [] };

  it('moderation: needs a decision, every checklist result, and a seller message unless approving', () => {
    const spec = moderationDecisionSpec(kase, '/listings/x', true);
    const sellerNotes = spec.fields?.find((field) => field.name === 'sellerVisibleNotes');
    expect(sellerNotes && fieldVisible(sellerNotes, { decision: 'APPROVE' })).toBe(false);
    expect(sellerNotes && fieldVisible(sellerNotes, { decision: 'REJECT' })).toBe(true);

    const errors = validateDecision(spec, { reason: REASON, choice: 'REJECT' });
    expect(errors).toHaveProperty('sellerVisibleNotes');
    expect(errors).toHaveProperty(['checklist.0.result']);
    expect(validateDecision(spec, { reason: REASON })).toHaveProperty('choice');
  });

  it('moderation: the built body passes the contract (checklist array, internal reason)', () => {
    const spec = moderationDecisionSpec(kase, '/listings/x', true);
    const values: Record<string, string> = { reason: REASON, choice: 'REQUEST_CHANGES', sellerVisibleNotes: 'Add the FSSAI number to the back label image.' };
    spec.fields?.forEach((field) => {
      if (field.name.startsWith('checklist.')) values[field.name] = 'PASS';
    });
    expect(validateDecision(spec, values)).toEqual({});
    const body = buildDecisionBody(spec, values);
    expect(body['checklist']).toEqual(
      expect.arrayContaining([{ code: 'LABEL_MATCHES_LISTING', result: 'PASS' }]),
    );
    const parsed = moderationDecisionSchema.parse(body);
    expect(parsed.internalNotesRestricted).toBe(REASON);
    expect(parsed.decision).toBe('REQUEST_CHANGES');
  });

  it('moderation: an approval drops the hidden seller message and prefills automatic checks', () => {
    const withAuto = moderationDecisionSpec({ ...kase, checklist: [{ code: 'GSTIN_ACTIVE', result: 'PASS' }] }, '/kyb/x', true);
    expect(withAuto.fields?.[0]).toMatchObject({ name: 'checklist.0.result', defaultValue: 'PASS' });
    const body = buildDecisionBody(withAuto, { reason: REASON, choice: 'APPROVE', 'checklist.0.result': 'PASS', sellerVisibleNotes: 'stale text' });
    expect(body).not.toHaveProperty('sellerVisibleNotes');
    expect(moderationDecisionSchema.safeParse(body).success).toBe(true);
  });

  it('moderation: closed cases and roles without moderation are read-only', () => {
    expect(moderationDecisionSpec({ ...kase, status: 'RESOLVED' }, '/', true).disabledReason).toMatch(/resolved/);
    expect(moderationDecisionSpec(kase, '/', false).disabledReason).toMatch(/cannot decide/);
  });

  it('manual refund: UPI and NEFT bodies pass the contract; amounts are converted to paise', () => {
    const spec = manualRefundSpec(ids.request, 49_950, null);
    expect(spec.fields?.find((field) => field.name === 'amountMinor')?.defaultValue).toBe('499.50');
    const upi = buildDecisionBody(spec, { reason: REASON, 'destination.method': 'UPI', 'destination.vpa': 'buyer@okaxis', 'destination.ifsc': 'HDFC0001234', amountMinor: '499.50', bankReference: 'UTR998877', paidAt: '2026-12-24T10:00' });
    expect(upi).toMatchObject({ destination: { method: 'UPI', vpa: 'buyer@okaxis' }, amountMinor: 49_950 });
    expect(upi['destination']).not.toHaveProperty('ifsc');
    expect(manualCompleteRefundSchema.safeParse(upi).success).toBe(true);

    const neftValues = { reason: REASON, 'destination.method': 'NEFT', 'destination.accountHolderName': 'Asha Rao', 'destination.accountNumber': '123456789012', 'destination.ifsc': 'HDFC0001234', amountMinor: '1,499', bankReference: 'NEFT00112233', paidAt: '2026-12-24T10:00' };
    expect(validateDecision(spec, neftValues)).toEqual({});
    expect(manualCompleteRefundSchema.safeParse(buildDecisionBody(spec, neftValues)).success).toBe(true);
    expect(validateDecision(spec, { ...neftValues, 'destination.ifsc': '' })).toHaveProperty(['destination.ifsc']);
  });

  it('grievance: a partial refund needs an amount; the resolution is the reason', () => {
    const spec = grievanceResolveSpec({ id: ids.request, resolvedAt: null }, null, (iso) => iso);
    expect(validateDecision(spec, { reason: REASON, choice: 'REFUND_PARTIAL' })).toHaveProperty('refundAmountMinor');
    const body = buildDecisionBody(spec, { reason: REASON, choice: 'REFUND_PARTIAL', refundAmountMinor: '250' });
    expect(resolveGrievanceSchema.parse(body)).toEqual({ resolution: REASON, remedy: 'REFUND_PARTIAL', refundAmountMinor: 25_000 });
    expect(grievanceResolveSpec({ id: ids.request, resolvedAt: '2026-12-20T00:00:00.000Z' }, null, () => '20 Dec').disabledReason).toBe('Resolved 20 Dec.');
  });

  it('recovery request: all three proofs must be confirmed; the body passes the contract', () => {
    const spec = recoveryRequestSpec(ids.bob, false);
    const values = { reason: REASON, contactType: 'phone', newContact: '+919876543210', 'evidence.preorderNumberMatched': true, 'evidence.paymentUtrLast6Matched': true, 'evidence.deliveryPincodeMatched': false };
    expect(validateDecision(spec, values)).toHaveProperty(['evidence.deliveryPincodeMatched']);
    const body = buildDecisionBody(spec, { ...values, 'evidence.deliveryPincodeMatched': true });
    expect(createRecoveryRequestSchema.safeParse(body).success).toBe(true);
    expect(recoveryRequestSpec(ids.bob, true).disabledReason).toMatch(/own account/);
  });

  it('MFA reset request: identity confirmation is required; the body passes the contract', () => {
    const spec = mfaResetRequestSpec(ids.carol, true, false);
    expect(spec.description).toMatch(/second SUPER_ADMIN/);
    expect(validateDecision(spec, { reason: REASON, 'evidence.method': 'VIDEO_CALL', 'evidence.identityConfirmed': false })).toHaveProperty(['evidence.identityConfirmed']);
    const body = buildDecisionBody(spec, { reason: REASON, 'evidence.method': 'VIDEO_CALL', 'evidence.identityConfirmed': true, 'evidence.notes': 'Ticket HL-2041' });
    expect(createMfaResetRequestSchema.parse(body)).toEqual({ reason: REASON, evidence: { method: 'VIDEO_CALL', identityConfirmed: true, notes: 'Ticket HL-2041' } });
    expect(mfaResetRequestSpec(ids.alice, false, true).disabledReason).toMatch(/your own/);
  });

  it('payout approval sends the confirmed net and the note', () => {
    const spec = payoutApproveSpec({ id: ids.request, status: 'AWAITING_APPROVAL', requestedById: ids.alice, netMinor: 1_234_500 }, viewer(ids.bob, ['FINANCE']));
    expect(spec.disabledReason).toBeNull();
    expect(approvePayoutSchema.parse(buildDecisionBody(spec, { reason: REASON }))).toEqual({ confirmNetMinor: 1_234_500, note: REASON });
  });

  it('payout PO verification: production advances only, never by the requester; the body passes the contract', () => {
    const advance = { id: ids.request, type: 'PRODUCTION_ADVANCE' as const, status: 'SCHEDULED' as const, requestedById: ids.alice };
    const spec = payoutVerifyPoSpec(advance, viewer(ids.bob, ['FINANCE']));
    expect(spec.disabledReason).toBeNull();
    expect(verifyPayoutPoSchema.parse(buildDecisionBody(spec, { reason: REASON }))).toEqual({ note: REASON });
    expect(payoutVerifyPoSpec(advance, viewer(ids.alice, ['FINANCE'])).disabledReason).toMatch(/You requested this payout/);
    expect(payoutVerifyPoSpec({ ...advance, type: 'DISPATCH_RELEASE' }, viewer(ids.bob, ['FINANCE'])).disabledReason).toMatch(/Only production advances/);
    expect(payoutVerifyPoSpec({ ...advance, status: 'AWAITING_APPROVAL' }, viewer(ids.bob, ['FINANCE'])).disabledReason).toMatch(/already|is verified/);
  });

  it('payout approval: the PO verifier cannot also approve (requester ≠ verifier ≠ approver)', () => {
    const payout = { id: ids.request, status: 'AWAITING_APPROVAL' as const, requestedById: ids.alice, netMinor: 5_000_000, poVerifiedById: ids.bob };
    expect(payoutApproveSpec(payout, viewer(ids.bob, ['FINANCE'])).disabledReason).toMatch(/You verified the supplier PO/);
    expect(payoutApproveSpec(payout, viewer(ids.carol, ['FINANCE'])).disabledReason).toBeNull();
  });

  it('payout rejection: only before approval; the reason is the contract field', () => {
    const spec = payoutRejectSpec({ id: ids.request, status: 'AWAITING_APPROVAL' }, viewer(ids.bob, ['FINANCE']));
    expect(spec.disabledReason).toBeNull();
    expect(rejectPayoutSchema.parse(buildDecisionBody(spec, { reason: REASON }))).toEqual({ reason: REASON });
    expect(payoutRejectSpec({ id: ids.request, status: 'APPROVED' }, viewer(ids.bob, ['FINANCE'])).disabledReason).toMatch(/can no longer be rejected/);
  });

  it('manual refund maker-checker: record once, then a different member approves', () => {
    const pending: Pick<AdminRefundDetailDto, 'id' | 'status' | 'manualPayment'> = { id: ids.request, status: 'MANUAL_REQUIRED', manualPayment: null };
    const recorded = { ...pending, manualPayment: { bankReference: 'UTR998877', recordedById: ids.alice, recordedAt: '2026-12-24T10:00:00.000Z' } };
    expect(manualRefundRecordBlock(pending, viewer(ids.alice, ['FINANCE']))).toBeNull();
    expect(manualRefundRecordBlock(recorded, viewer(ids.alice, ['FINANCE']))).toMatch(/already recorded/);
    expect(manualRefundApproveSpec(pending, viewer(ids.bob, ['FINANCE'])).disabledReason).toMatch(/Record the manual payment first/);
    expect(manualRefundApproveSpec(recorded, viewer(ids.alice, ['FINANCE'])).disabledReason).toMatch(/You recorded this payment/);
    const approve = manualRefundApproveSpec(recorded, viewer(ids.bob, ['FINANCE']));
    expect(approve.disabledReason).toBeNull();
    expect(manualApproveRefundSchema.parse(buildDecisionBody(approve, { reason: REASON }))).toEqual({ note: REASON });
  });

  it('converts rupees to paise strictly', () => {
    expect(rupeesToMinor('1499')).toBe(149_900);
    expect(rupeesToMinor('₹ 1,499.5')).toBe(149_950);
    expect(rupeesToMinor('0.05')).toBe(5);
    for (const bad of ['', '0', '-5', '1.999', 'abc', '1e3']) expect(rupeesToMinor(bad)).toBeNull();
    expect(validateDecision({ ...simple, fields: [{ name: 'amountMinor', label: 'Amount', kind: 'money' }] }, { reason: REASON, amountMinor: '12.345' })).toHaveProperty('amountMinor');
  });
});
