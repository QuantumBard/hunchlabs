import { platformPermissionsForRoles } from '@hunchlabs/auth';
import type { MeDto, PlatformRole, StaffApprovalRequestDto } from '@hunchlabs/contracts';

import type { GateClaims } from '@/lib/auth/staff-gate';
import type { Viewer } from '@/lib/decisions/rules';

export const NOW_SEC = 1_798_000_000;
export const STAFF_DOMAINS = ['hunchlabs.in'];

export const ids = {
  alice: '11111111-1111-4111-8111-111111111111',
  bob: '22222222-2222-4222-8222-222222222222',
  carol: '33333333-3333-4333-8333-333333333333',
  request: '44444444-4444-4444-8444-444444444444',
};

export function claims(overrides: Partial<GateClaims> = {}): GateClaims {
  return {
    sub: ids.alice,
    email: 'alice@hunchlabs.in',
    aal: 'aal2',
    amr: [
      { method: 'totp', timestamp: NOW_SEC - 60 },
      { method: 'oauth', timestamp: NOW_SEC - 3_600 },
    ],
    ...overrides,
  };
}

export function me(roles: PlatformRole[], overrides: Partial<Pick<MeDto, 'provisioned' | 'needsConsent'>> = {}): MeDto {
  return {
    provisioned: true,
    needsConsent: false,
    auth: { userId: ids.alice, email: 'alice@hunchlabs.in', phone: null },
    user: null,
    session: { sessionId: null, aal: 'aal2', mfaVerified: true, mfaEnrolled: true },
    memberships: [],
    platform: { roles, permissions: [...platformPermissionsForRoles(roles)] },
    requiredConsents: [],
    ...overrides,
  };
}

export function viewer(userId: string, roles: PlatformRole[]): Viewer {
  return { userId, roles, permissions: [...platformPermissionsForRoles(roles)] };
}

export function approvalRequest(overrides: Partial<StaffApprovalRequestDto> = {}): StaffApprovalRequestDto {
  return {
    id: ids.request,
    kind: 'PLATFORM_ROLE_GRANT',
    status: 'PENDING',
    targetUserId: ids.carol,
    targetLabel: 'carol@hunchlabs.in',
    role: 'SUPER_ADMIN',
    recoveryType: null,
    contactType: null,
    newContactMasked: null,
    evidence: null,
    reason: 'Second on-call SUPER_ADMIN for the launch rota',
    requestedById: ids.alice,
    requestedByLabel: 'alice@hunchlabs.in',
    requestedAt: '2026-12-24T04:30:00.000Z',
    expiresAt: '2026-12-26T04:30:00.000Z',
    decidedById: null,
    decidedByLabel: null,
    decidedAt: null,
    decisionReason: null,
    ...overrides,
  };
}
