import { ApiClientError } from '@hunchlabs/api-client';
import { describe, expect, it } from 'vitest';

import { ADMIN_ACTION_ROUTES, ASSUMED_READ_ROUTES, buildActionPath, isAdminActionRoute, routeSpec } from '@/lib/actions/routes';
import { classifyApiError, classifyStatus, isMissingEndpoint } from '@/lib/api/errors';
import { label } from '@/lib/format';

import { ids } from './fixtures';

const apiError = (status: number, code: string, message: string, network = false) => new ApiClientError({ status, code: code as never, message, network, requestId: 'req-1' });

describe('"endpoint not available" detection', () => {
  it('treats Nest unknown-route 404s as a missing endpoint, not a missing record', () => {
    expect(isMissingEndpoint(404, 'NOT_FOUND', 'Cannot GET /v1/admin/risk-signals')).toBe(true);
    expect(isMissingEndpoint(404, 'NOT_FOUND', 'Cannot POST /v1/admin/grievances/x/acknowledge')).toBe(true);
    expect(isMissingEndpoint(404, 'NOT_FOUND', 'Payout not found')).toBe(false);
    expect(isMissingEndpoint(403, 'NOT_FOUND', 'Cannot GET /v1/x')).toBe(false);
  });

  it('classifies API failures for the screens', () => {
    expect(classifyStatus(404, 'NOT_FOUND', 'User not found')).toBe('not-found');
    expect(classifyStatus(401, 'STEP_UP_REQUIRED', 'Verify again')).toBe('step-up');
    expect(classifyStatus(401, 'MFA_REQUIRED', 'aal2')).toBe('step-up');
    expect(classifyStatus(401, 'SESSION_REVOKED', 'Signed out')).toBe('session');
    expect(classifyStatus(403, 'MAKER_CHECKER_VIOLATION', 'Not you')).toBe('forbidden');
    expect(classifyStatus(503, 'SERVICE_UNAVAILABLE', 'Down')).toBe('unavailable');
    expect(classifyStatus(0, 'NETWORK_ERROR', 'offline', true)).toBe('unavailable');
    expect(classifyStatus(409, 'CONFLICT', 'Duplicate')).toBe('error');
  });

  it('keeps the route, request id and field errors', () => {
    const missing = classifyApiError(apiError(404, 'NOT_FOUND', 'Cannot GET /v1/admin/payouts/x'), 'GET /v1/admin/payouts/:payoutId');
    expect(missing).toMatchObject({ kind: 'missing-endpoint', route: 'GET /v1/admin/payouts/:payoutId', requestId: 'req-1' });
    expect(classifyApiError(new Error('boom'), 'GET /x')).toMatchObject({ kind: 'error', message: 'boom', requestId: null });
  });
});

describe('admin action allowlist', () => {
  it('only accepts listed routes, not prototype keys', () => {
    expect(isAdminActionRoute('payout.approve')).toBe(true);
    for (const bad of ['constructor', '__proto__', 'toString', 'payout.delete', '', 42, null]) expect(isAdminActionRoute(bad)).toBe(false);
  });

  it('fills id-like params and rejects missing, extra or path-breaking values', () => {
    expect(buildActionPath('payout.approve', { payoutId: ids.request })).toBe(`/admin/payouts/${ids.request}/approve`);
    expect(buildActionPath('staff.revoke', { userId: ids.bob, role: 'SUPER_ADMIN' })).toBe(`/admin/staff/${ids.bob}/roles/SUPER_ADMIN/revoke`);
    expect(buildActionPath('staff.grant', {})).toBe('/admin/staff/grants');
    expect(buildActionPath('payout.approve', {})).toBeNull();
    expect(buildActionPath('payout.approve', { payoutId: ids.request, extra: 'x' })).toBeNull();
    for (const bad of ['../users', 'a/b', 'a?b=1', 'a%2F', 'x'.repeat(65), '']) expect(buildActionPath('payout.approve', { payoutId: bad })).toBeNull();
    expect(buildActionPath('nope', { payoutId: ids.request })).toBeNull();
  });

  it('sends idempotency keys for money and irreversible commands', () => {
    for (const route of ['payout.approve', 'refund.retry', 'refund.manualComplete', 'preorder.void', 'batch.forceFail', 'batch.riskHold', 'chargeback.accept'] as const) {
      expect(routeSpec(route).idempotent).toBe(true);
    }
    expect(routeSpec('user.suspend')).not.toHaveProperty('idempotent');
  });

  it('assumes no route once the API serves it, and validates every money action with its contract', () => {
    const assumed = Object.entries(ADMIN_ACTION_ROUTES).flatMap(([name, spec]) => ('assumed' in spec && spec.assumed ? [name] : []));
    expect(assumed).toEqual([]);
    expect(ASSUMED_READ_ROUTES).toEqual([]);
    for (const name of ['payout.verifyPo', 'payout.approve', 'payout.reject', 'refund.retry', 'refund.manualComplete', 'refund.manualApprove', 'grievance.acknowledge', 'discrepancy.resolve', 'chargeback.accept', 'chargeback.submitEvidence'] as const) {
      expect(routeSpec(name).schema, name).toBeDefined();
    }
    // The API takes `note` / `body`; the old assumed field names are rejected (strict bodies).
    expect(routeSpec('chargeback.accept').schema?.safeParse({ reason: 'The courier lost the parcel.' }).success).toBe(false);
    expect(routeSpec('grievance.acknowledge').schema?.safeParse({ note: 'We are looking into it.' }).success).toBe(false);
  });

  it('validates bodies with the contract schema where one exists', () => {
    const schema = routeSpec('batch.forceFail').schema;
    expect(schema?.safeParse({ reason: 'Seller cannot ship, confirmed by phone', confirm: true }).success).toBe(true);
    expect(schema?.safeParse({ reason: 'Seller cannot ship, confirmed by phone' }).success).toBe(false);
  });
});

describe('labels', () => {
  it('humanises enums and camelCase keys', () => {
    expect(label('VIDEO_CALL')).toBe('Video call');
    expect(label('paymentUtrLast6Matched')).toBe('Payment UTR last 6 matched');
    expect(label('preorderNumberMatched')).toBe('Pre-order number matched');
    expect(label('GSTIN_ACTIVE')).toBe('GSTIN active');
    expect(label('nameMatchScore')).toBe('Name match score');
    expect(label(null)).toBe('—');
  });
});
