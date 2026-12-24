import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type AuthenticatedActor, PERMISSIONS, PLATFORM_PERMISSIONS, type TenantContext } from '@hunchlabs/auth';
import { buildTestActor, buildTestTenantContext } from '@hunchlabs/test-utils';
import { describe, expect, it } from 'vitest';

import { ApiException } from '../../src/common/errors/api.exception';
import { MfaEnrolledGuard } from '../../src/modules/identity/guards/mfa-enrolled.guard';
import { MfaGuard } from '../../src/modules/identity/guards/mfa.guard';
import { PermissionGuard } from '../../src/modules/identity/guards/permission.guard';
import { RecentAuthGuard } from '../../src/modules/identity/guards/recent-auth.guard';
import { StaffGuard } from '../../src/modules/identity/guards/staff.guard';
import { StepUpGuard } from '../../src/modules/identity/guards/step-up.guard';
import { VerifiedGuard } from '../../src/modules/identity/guards/verified.guard';
import {
  RECENT_AUTH_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_PLATFORM_PERMISSIONS_KEY,
  REQUIRED_VERIFIED_KEY,
  STEP_UP_KEY,
} from '../../src/modules/identity/metadata';

const now = () => Math.floor(Date.now() / 1000);

function contextFor(
  request: { actor?: AuthenticatedActor; tenant?: TenantContext },
  metadata: Record<string, unknown> = {},
): ExecutionContext {
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) Reflect.defineMetadata(key, value, handler);
  class Target {}
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => Target,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}), getNext: () => undefined }),
  } as unknown as ExecutionContext;
}

function errorOf(run: () => unknown): { status: number; code: string; details: unknown } | null {
  try {
    run();
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const exception = error as ApiException;
    const body = exception.getResponse() as { code: string; details: unknown };
    return { status: exception.getStatus(), code: body.code, details: body.details };
  }
}

const reflector = new Reflector();
const env = { STEP_UP_MAX_AGE_SEC: 300, RECENT_AUTH_MAX_AGE_SEC: 600 };

describe('PermissionGuard', () => {
  const guard = new PermissionGuard(reflector);

  it('allows a role that holds every required permission and names the missing ones otherwise', () => {
    const metadata = { [REQUIRED_PERMISSIONS_KEY]: [PERMISSIONS.PRODUCT_WRITE] };
    expect(guard.canActivate(contextFor({ tenant: buildTestTenantContext({ role: 'MANAGER' }) }, metadata))).toBe(true);

    const denied = errorOf(() => guard.canActivate(contextFor({ tenant: buildTestTenantContext({ role: 'VIEWER' }) }, metadata)));
    expect(denied).toMatchObject({ status: 403, code: 'PERMISSION_DENIED', details: { required: ['product:write'], role: 'VIEWER' } });
  });

  it('keeps payout account changes OWNER-only', () => {
    const metadata = { [REQUIRED_PERMISSIONS_KEY]: [PERMISSIONS.PAYOUT_ACCOUNT_MANAGE] };
    expect(guard.canActivate(contextFor({ tenant: buildTestTenantContext({ role: 'OWNER' }) }, metadata))).toBe(true);
    expect(errorOf(() => guard.canActivate(contextFor({ tenant: buildTestTenantContext({ role: 'ADMIN' }) }, metadata)))?.code).toBe(
      'PERMISSION_DENIED',
    );
  });
});

describe('StaffGuard', () => {
  const guard = new StaffGuard(reflector);
  const metadata = { [REQUIRED_PLATFORM_PERMISSIONS_KEY]: [PLATFORM_PERMISSIONS.PAYOUT_APPROVE] };

  it('rejects non-staff with STAFF_ONLY', () => {
    expect(errorOf(() => guard.canActivate(contextFor({ actor: buildTestActor() }, metadata)))).toMatchObject({
      status: 403,
      code: 'STAFF_ONLY',
    });
  });

  it('requires aal2 on every staff request', () => {
    const actor = buildTestActor({ platformRoles: ['FINANCE'], aal: 'aal1' });
    expect(errorOf(() => guard.canActivate(contextFor({ actor }, metadata)))).toMatchObject({ status: 401, code: 'MFA_REQUIRED' });
  });

  it('enforces separation of duties: SUPER_ADMIN cannot approve payouts, FINANCE can', () => {
    const superAdmin = buildTestActor({ platformRoles: ['SUPER_ADMIN'], aal: 'aal2' });
    expect(errorOf(() => guard.canActivate(contextFor({ actor: superAdmin }, metadata)))?.code).toBe('PERMISSION_DENIED');
    const finance = buildTestActor({ platformRoles: ['FINANCE'], aal: 'aal2' });
    expect(guard.canActivate(contextFor({ actor: finance }, metadata))).toBe(true);
  });
});

describe('StepUpGuard', () => {
  const guard = new StepUpGuard(reflector, env);
  const metadata = { [STEP_UP_KEY]: { action: 'CHANGE_PAYOUT_ACCOUNT' } };

  it('requires aal2 with a TOTP verification inside the window', () => {
    const fresh = buildTestActor({ aal: 'aal2', amr: [{ method: 'totp', timestamp: now() - 30 }] });
    expect(guard.canActivate(contextFor({ actor: fresh }, metadata))).toBe(true);

    const stale = buildTestActor({ aal: 'aal2', amr: [{ method: 'totp', timestamp: now() - 301 }] });
    expect(errorOf(() => guard.canActivate(contextFor({ actor: stale }, metadata)))).toMatchObject({
      status: 401,
      code: 'STEP_UP_REQUIRED',
      details: { requiredAal: 'aal2', maxAgeSec: 300, action: 'CHANGE_PAYOUT_ACCOUNT' },
    });

    const aal1 = buildTestActor({ aal: 'aal1', amr: [{ method: 'otp', timestamp: now() }] });
    expect(errorOf(() => guard.canActivate(contextFor({ actor: aal1 }, metadata)))?.code).toBe('STEP_UP_REQUIRED');
  });

  it('does not accept a fresh OTP sign-in as step-up when the TOTP is old', () => {
    const actor = buildTestActor({
      aal: 'aal2',
      amr: [
        { method: 'otp', timestamp: now() - 5 },
        { method: 'totp', timestamp: now() - 3600 },
      ],
    });
    expect(errorOf(() => guard.canActivate(contextFor({ actor }, metadata)))?.code).toBe('STEP_UP_REQUIRED');
  });

  it('honours a per-route maxAgeSec', () => {
    const actor = buildTestActor({ aal: 'aal2', amr: [{ method: 'totp', timestamp: now() - 90 }] });
    const strict = { [STEP_UP_KEY]: { action: null, maxAgeSec: 60 } };
    expect(errorOf(() => guard.canActivate(contextFor({ actor }, strict)))?.details).toMatchObject({ maxAgeSec: 60 });
  });
});

describe('RecentAuthGuard, MfaGuard, MfaEnrolledGuard, VerifiedGuard', () => {
  it('RecentAuthGuard: 401 REAUTH_REQUIRED after the window', () => {
    const guard = new RecentAuthGuard(reflector, env);
    const recent = buildTestActor({ amr: [{ method: 'otp', timestamp: now() - 100 }] });
    expect(guard.canActivate(contextFor({ actor: recent }, { [RECENT_AUTH_KEY]: {} }))).toBe(true);
    const old = buildTestActor({ amr: [{ method: 'otp', timestamp: now() - 601 }] });
    expect(errorOf(() => guard.canActivate(contextFor({ actor: old }, { [RECENT_AUTH_KEY]: {} })))?.code).toBe('REAUTH_REQUIRED');
  });

  it('MfaGuard: aal2 only', () => {
    const guard = new MfaGuard();
    expect(guard.canActivate(contextFor({ actor: buildTestActor({ aal: 'aal2' }) }))).toBe(true);
    expect(errorOf(() => guard.canActivate(contextFor({ actor: buildTestActor() })))).toMatchObject({ status: 401, code: 'MFA_REQUIRED' });
  });

  it('MfaEnrolledGuard: needs a verified factor', () => {
    const guard = new MfaEnrolledGuard();
    expect(guard.canActivate(contextFor({ actor: buildTestActor({ mfaEnrolled: true }) }))).toBe(true);
    expect(errorOf(() => guard.canActivate(contextFor({ actor: buildTestActor() })))?.code).toBe('MFA_ENROLMENT_REQUIRED');
  });

  it('VerifiedGuard: phone and email', () => {
    const guard = new VerifiedGuard(reflector);
    const phone = { [REQUIRED_VERIFIED_KEY]: ['phone'] };
    expect(guard.canActivate(contextFor({ actor: buildTestActor() }, phone))).toBe(true);
    expect(errorOf(() => guard.canActivate(contextFor({ actor: buildTestActor({ phoneVerified: false }) }, phone)))).toMatchObject({
      status: 403,
      code: 'PHONE_VERIFICATION_REQUIRED',
    });
    const email = { [REQUIRED_VERIFIED_KEY]: ['email'] };
    expect(errorOf(() => guard.canActivate(contextFor({ actor: buildTestActor({ emailVerified: false }) }, email)))?.code).toBe(
      'EMAIL_VERIFICATION_REQUIRED',
    );
  });

  it('route guards refuse to run without an actor (misused @Public route)', () => {
    expect(errorOf(() => new MfaGuard().canActivate(contextFor({})))).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });
});
