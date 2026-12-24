import { describe, expect, it } from 'vitest';

import { approvalActions, payoutApprovalBlock, requesterLabel } from '@/lib/decisions/rules';

import { approvalRequest, ids, viewer } from './fixtures';

describe('maker-checker approvals (approver ≠ requester ≠ target)', () => {
  const request = approvalRequest();

  it('the requester cannot approve and can only withdraw', () => {
    const rules = approvalActions(request, viewer(ids.alice, ['SUPER_ADMIN']));
    expect(rules.canApprove).toBe(false);
    expect(rules.approveBlockedReason).toMatch(/You raised this request/);
    expect(rules).toMatchObject({ canReject: true, rejectLabel: 'Withdraw request' });
  });

  it('the target cannot decide a request about their own account', () => {
    const rules = approvalActions(request, viewer(ids.carol, ['SUPER_ADMIN']));
    expect(rules.canApprove).toBe(false);
    expect(rules.approveBlockedReason).toMatch(/your own account/);
    expect(rules.canReject).toBe(false);
  });

  it('a different SUPER_ADMIN can approve or reject', () => {
    expect(approvalActions(request, viewer(ids.bob, ['SUPER_ADMIN']))).toEqual({ canApprove: true, approveBlockedReason: null, canReject: true, rejectLabel: 'Reject' });
  });

  it('other staff roles cannot approve or reject', () => {
    for (const role of ['SUPPORT', 'MODERATOR', 'FINANCE'] as const) {
      const rules = approvalActions(request, viewer(ids.bob, [role]));
      expect(rules.canApprove).toBe(false);
      expect(rules.approveBlockedReason).toMatch(/Only a SUPER_ADMIN/);
      expect(rules.canReject).toBe(false);
    }
  });

  it('recovery requests follow the same rule: SUPPORT raises, another SUPER_ADMIN approves', () => {
    const recovery = approvalRequest({ kind: 'ACCOUNT_RECOVERY', role: null, recoveryType: 'MFA_RESET', requestedById: ids.bob });
    expect(approvalActions(recovery, viewer(ids.bob, ['SUPPORT'])).rejectLabel).toBe('Withdraw request');
    expect(approvalActions(recovery, viewer(ids.bob, ['SUPPORT'])).canApprove).toBe(false);
    expect(approvalActions(recovery, viewer(ids.alice, ['SUPER_ADMIN'])).canApprove).toBe(true);
  });

  it('decided requests are closed for everyone', () => {
    for (const status of ['APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'] as const) {
      const rules = approvalActions(approvalRequest({ status }), viewer(ids.bob, ['SUPER_ADMIN']));
      expect(rules.canApprove).toBe(false);
      expect(rules.canReject).toBe(false);
      expect(rules.approveBlockedReason).toBe(`This request is ${status.toLowerCase()}.`);
    }
  });
});

describe('payout approval (FINANCE, approver ≠ requester)', () => {
  const payout = { status: 'AWAITING_APPROVAL' as const, requestedById: ids.alice };

  it('blocks the requester and shows why', () => {
    expect(payoutApprovalBlock(payout, viewer(ids.alice, ['FINANCE']))).toMatch(/You requested this payout/);
  });

  it('lets a different FINANCE member approve', () => {
    expect(payoutApprovalBlock(payout, viewer(ids.bob, ['FINANCE']))).toBeNull();
  });

  it('SUPER_ADMIN alone cannot release money', () => {
    expect(payoutApprovalBlock(payout, viewer(ids.bob, ['SUPER_ADMIN']))).toMatch(/Only FINANCE/);
  });

  it('only payouts awaiting approval can be approved', () => {
    expect(payoutApprovalBlock({ ...payout, status: 'CLAWED_BACK' }, viewer(ids.bob, ['FINANCE']))).toBe('This payout is clawed back.');
  });

  it('labels who requested it', () => {
    expect(requesterLabel(null, { userId: ids.bob })).toBe('System (scheduled)');
    expect(requesterLabel(ids.bob, { userId: ids.bob })).toBe('You');
    expect(requesterLabel(ids.alice, { userId: ids.bob }, new Map([[ids.alice, 'alice@hunchlabs.in']]))).toBe('alice@hunchlabs.in');
    expect(requesterLabel(ids.alice, { userId: ids.bob })).toBe('Staff 11111111');
  });
});
