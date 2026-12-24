import type { ExecutionContext } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';
import { describe, expect, it } from 'vitest';

import { StaffSessionGuard, StaffSessionService } from '../../../src/modules/admin-identity/guards/staff-session.guard';

const now = () => Math.floor(Date.now() / 1000);

function actor(overrides: Partial<AuthenticatedActor> = {}): AuthenticatedActor {
  return {
    userId: 'staff-1',
    authSubjectId: 'staff-1',
    sessionId: 'session-1',
    aal: 'aal2',
    amr: [
      { method: 'totp', timestamp: now() - 30 },
      { method: 'oauth', timestamp: now() - 600 },
    ],
    mfaVerified: true,
    mfaEnrolled: true,
    email: 'ops@hunchlabs.test',
    emailVerified: true,
    phone: null,
    phoneVerified: false,
    provisioned: true,
    needsConsent: false,
    status: 'ACTIVE',
    primaryIntent: null,
    sellerAccessGranted: false,
    platformRoles: ['SUPPORT'],
    platformPermissions: ['admin.user:read'],
    issuedAt: now(),
    ...overrides,
  };
}

function contextFor(requestActor: AuthenticatedActor | undefined): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => ({ actor: requestActor }) }) } as unknown as ExecutionContext;
}

function service(
  kind: 'jwt_claims' | 'supabase_db',
  rows: Array<{ created_at: Date | null; refreshed_at: Date | null }> = [],
  appEnv: 'local' | 'ci' | 'staging' | 'production' = 'ci',
) {
  const prisma = { $queryRaw: async () => rows } as never;
  const facts = { kind } as never;
  return new StaffSessionService(prisma, facts, { maxAgeSec: 43_200, idleSec: 3_600 }, { STEP_UP_MAX_AGE_SEC: 300, NODE_ENV: 'test', APP_ENV: appEnv });
}

describe('StaffSessionGuard', () => {
  it('lets fresh staff sessions and non-staff callers through (StaffGuard answers non-staff)', async () => {
    const guard = new StaffSessionGuard(service('jwt_claims'));
    await expect(guard.canActivate(contextFor(actor()))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor(actor({ platformRoles: [], amr: [{ method: 'otp', timestamp: now() - 90_000 }] })))).resolves.toBe(true);
  });

  it('refuses e-mail OTP staff sessions in hosted environments, but not locally or in CI', async () => {
    const otpSession = actor({ amr: [{ method: 'totp', timestamp: now() - 30 }, { method: 'otp', timestamp: now() - 600 }] });
    for (const hostedEnv of ['staging', 'production'] as const) {
      await expect(new StaffSessionGuard(service('jwt_claims', [], hostedEnv)).canActivate(contextFor(otpSession))).rejects.toMatchObject({
        response: { code: 'SESSION_REVOKED', details: { reason: 'STAFF_SIGN_IN_METHOD' } },
      });
      await expect(new StaffSessionGuard(service('jwt_claims', [], hostedEnv)).canActivate(contextFor(actor()))).resolves.toBe(true);
    }
    for (const devEnv of ['local', 'ci'] as const) {
      await expect(new StaffSessionGuard(service('jwt_claims', [], devEnv)).canActivate(contextFor(otpSession))).resolves.toBe(true);
    }
  });

  it('rejects a staff session older than 12 h with SESSION_REVOKED', async () => {
    const guard = new StaffSessionGuard(service('jwt_claims'));
    const old = actor({ amr: [{ method: 'totp', timestamp: now() - 10 }, { method: 'oauth', timestamp: now() - 13 * 3600 }] });
    await expect(guard.canActivate(contextFor(old))).rejects.toMatchObject({
      response: { code: 'SESSION_REVOKED', details: { reason: 'STAFF_SESSION_MAX_AGE' } },
    });
  });

  it('uses auth.sessions created/refreshed times when the API reads Supabase facts', async () => {
    const idle = new StaffSessionGuard(service('supabase_db', [{ created_at: new Date(Date.now() - 2 * 3600_000), refreshed_at: new Date(Date.now() - 61 * 60_000) }]));
    await expect(idle.canActivate(contextFor(actor()))).rejects.toMatchObject({ response: { details: { reason: 'STAFF_SESSION_IDLE' } } });

    const active = new StaffSessionGuard(service('supabase_db', [{ created_at: new Date(Date.now() - 2 * 3600_000), refreshed_at: new Date(Date.now() - 5 * 60_000) }]));
    await expect(active.canActivate(contextFor(actor()))).resolves.toBe(true);
  });

  it('describes the session limits and the step-up window', async () => {
    const described = await service('jwt_claims').describe(actor());
    expect(described).toMatchObject({ userId: 'staff-1', roles: ['SUPPORT'], aal: 'aal2', idleTimeoutSec: 3_600 });
    expect(Date.parse(described.sessionExpiresAt!) - Date.parse(described.sessionStartedAt!)).toBe(43_200_000);
    expect(described.stepUpFreshUntil).not.toBeNull();

    const stale = await service('jwt_claims').describe(actor({ amr: [{ method: 'totp', timestamp: now() - 900 }, { method: 'oauth', timestamp: now() - 1000 }] }));
    expect(stale.stepUpFreshUntil).toBeNull();
  });
});
