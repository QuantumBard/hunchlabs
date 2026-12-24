import { platformPermissionsForRoles } from '@hunchlabs/auth';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ApprovalCard, approvalTitle } from '@/components/approval-card';
import { DecisionForm } from '@/components/decision-form';
import { EndpointState, NoAccess } from '@/components/endpoint-state';
import { NavLinks } from '@/components/nav-links';
import { SlaBadge } from '@/components/sla-badge';
import type { AdminAction } from '@/lib/actions/types';
import type { LoadError } from '@/lib/api/errors';
import type { DecisionSpec } from '@/lib/decisions/rules';
import { manualRefundSpec, moderationDecisionSpec } from '@/lib/decisions/specs';
import { visibleNav } from '@/lib/nav';

import { approvalRequest, ids, viewer } from './fixtures';

const action: AdminAction = vi.fn(async () => ({ ok: true as const, data: null }));
const spec: DecisionSpec = { id: 'suspend', title: 'Suspend account', route: 'user.suspend', params: { userId: ids.bob }, submitLabel: 'Suspend', tone: 'destructive', reasonField: 'reason', revalidate: '/users' };

/** The reason textarea in rendered markup. */
function reasonTextarea(html: string): string {
  return html.match(/<textarea[^>]*>/)?.[0] ?? '';
}

describe('DecisionForm', () => {
  it('always renders a required reason and the audit hint', () => {
    const html = renderToStaticMarkup(<DecisionForm spec={spec} action={action} />);
    expect(html).toContain('Reason (recorded in the audit trail)');
    expect(reasonTextarea(html)).toMatch(/required=""/);
    expect(html).toContain('At least 10 characters.');
    expect(html).toContain('Suspend');
  });

  it('says so when the route has no reason field yet (reason still required)', () => {
    const html = renderToStaticMarkup(<DecisionForm spec={{ ...manualRefundSpec(ids.request, 49_900, null), reasonField: null }} action={action} />);
    expect(html).toContain('Not sent: this API route has no reason field yet');
    expect(reasonTextarea(html)).toMatch(/required=""/);
  });

  it('is read-only with the rule shown when blocked', () => {
    const html = renderToStaticMarkup(<DecisionForm spec={{ ...spec, disabledReason: 'You cannot suspend your own account.' }} action={action} />);
    expect(html).toContain('role="note"');
    expect(html).toContain('You cannot suspend your own account.');
    expect(reasonTextarea(html)).toMatch(/disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it('renders decision choices and hides the seller message until a non-approval is picked', () => {
    const html = renderToStaticMarkup(<DecisionForm spec={moderationDecisionSpec({ id: ids.request, status: 'OPEN', subjectType: 'BATCH_TERMS', checklist: [] }, '/batches/x', true)} action={action} />);
    for (const choice of ['Approve', 'Request changes', 'Reject']) expect(html).toContain(choice);
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html).toContain('Batch goal, MOQ and tiers add up');
    expect(html).not.toContain('Message to the seller');
    expect(html).toContain('Internal reason (staff only, audit trail)');
  });
});

describe('ApprovalCard', () => {
  it('shows the requester that a different SUPER_ADMIN must approve, and offers only a withdrawal', () => {
    const html = renderToStaticMarkup(<ApprovalCard request={approvalRequest()} viewer={viewer(ids.alice, ['SUPER_ADMIN'])} action={action} approveRoute="staff.approveGrant" rejectRoute="staff.rejectGrant" revalidate="/staff" />);
    expect(html).toContain('Grant SUPER_ADMIN to carol@hunchlabs.in');
    expect(html).toContain('You (alice@hunchlabs.in)');
    expect(html).toContain('You raised this request. A different SUPER_ADMIN must approve it.');
    expect(html).toContain('Withdraw request');
  });

  it('lets another SUPER_ADMIN decide, and asks to re-enter the new contact for a contact change', () => {
    const request = approvalRequest({ kind: 'ACCOUNT_RECOVERY', role: null, recoveryType: 'CONTACT_CHANGE', contactType: 'email', newContactMasked: 'a***@example.com', evidence: { preorderNumberMatched: true, paymentUtrLast6Matched: true, deliveryPincodeMatched: true } });
    const html = renderToStaticMarkup(<ApprovalCard request={request} viewer={viewer(ids.bob, ['SUPER_ADMIN'])} action={action} approveRoute="recovery.approve" rejectRoute="recovery.reject" revalidate="/recovery" />);
    expect(html).toContain('Replace email for carol@hunchlabs.in');
    expect(html).toContain('New email (re-entered)');
    expect(html).not.toContain('role="note"');
    expect(html).toContain('Pre-order number matched ✓ · Payment UTR last 6 matched ✓ · Delivery pincode matched ✓');
  });

  it('titles authenticator resets and hides the forms once decided', () => {
    const reset = approvalRequest({ kind: 'ACCOUNT_RECOVERY', role: null, recoveryType: 'MFA_RESET', status: 'APPROVED', decidedById: ids.bob, decidedByLabel: 'bob@hunchlabs.in', decidedAt: '2026-12-24T06:00:00.000Z', decisionReason: 'Verified on a video call with HR' });
    expect(approvalTitle(reset)).toBe('Reset authenticator for carol@hunchlabs.in');
    const html = renderToStaticMarkup(<ApprovalCard request={reset} viewer={viewer(ids.bob, ['SUPER_ADMIN'])} action={action} approveRoute="recovery.approve" rejectRoute="recovery.reject" revalidate="/recovery" />);
    expect(html).toContain('bob@hunchlabs.in');
    expect(html).not.toContain('<form');
  });
});

describe('EndpointState and navigation', () => {
  const error = (kind: LoadError['kind']): LoadError => ({ kind, status: 404, code: 'NOT_FOUND', message: 'Cannot GET /v1/admin/risk-signals', requestId: 'req-9', route: 'GET /v1/admin/risk-signals', details: null, fieldErrors: [] });

  it('names the missing route', () => {
    const html = renderToStaticMarkup(<EndpointState error={error('missing-endpoint')} />);
    expect(html).toContain('Endpoint not available yet');
    expect(html).toContain('GET /v1/admin/risk-signals');
  });

  it('distinguishes forbidden reads and sections outside the role', () => {
    expect(renderToStaticMarkup(<EndpointState error={{ ...error('forbidden'), message: 'Missing admin.finance:read' }} subject="payouts" />)).toContain('Your platform role cannot read payouts.');
    expect(renderToStaticMarkup(<NoAccess section="payout approvals" />)).toContain('does not include payout approvals');
  });

  it('renders only the sections of the role, with the active one marked', () => {
    const html = renderToStaticMarkup(<NavLinks items={visibleNav(platformPermissionsForRoles(['FINANCE']))} pathname="/payouts/abc" />);
    expect(html).toContain('Payout approvals');
    expect(html).not.toContain('Moderation queues');
    expect(html).not.toContain('Staff &amp; roles');
    expect(html).toMatch(/aria-current="page"[^>]*>Payout approvals|href="\/payouts"[^>]*aria-current="page"/);
  });

  it('SLA badge shows overdue timers', () => {
    const html = renderToStaticMarkup(<SlaBadge noun="Acknowledgement" startAt="2026-12-20T00:00:00.000Z" dueAt="2026-12-22T00:00:00.000Z" now={new Date('2026-12-22T03:00:00.000Z')} />);
    expect(html).toContain('Acknowledgement: overdue by 3 h');
  });
});
