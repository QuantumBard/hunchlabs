import {
  ORGANISATION_ROLE_PERMISSIONS,
  platformPermissionsForRoles,
  type AuthenticatedActor,
  type TenantContext,
} from '@hunchlabs/auth';
import type { OrganisationRole } from '@hunchlabs/contracts';

export const TEST_ORGANISATION_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_MEMBERSHIP_ID = '33333333-3333-4333-8333-333333333333';

export function buildTestTenantContext(
  overrides: Partial<TenantContext> & { role?: OrganisationRole } = {},
): TenantContext {
  const role: OrganisationRole = overrides.role ?? 'OWNER';
  return {
    organisationId: overrides.organisationId ?? TEST_ORGANISATION_ID,
    membershipId: overrides.membershipId ?? TEST_MEMBERSHIP_ID,
    userId: overrides.userId ?? TEST_USER_ID,
    role,
    permissions: overrides.permissions ?? ORGANISATION_ROLE_PERMISSIONS[role],
  };
}

/** A provisioned, consented, phone-verified buyer at aal1 unless overridden. */
export function buildTestActor(overrides: Partial<AuthenticatedActor> = {}): AuthenticatedActor {
  const platformRoles = overrides.platformRoles ?? [];
  const nowSec = Math.floor(Date.now() / 1000);
  const aal = overrides.aal ?? 'aal1';
  return {
    userId: TEST_USER_ID,
    authSubjectId: overrides.userId ?? TEST_USER_ID,
    sessionId: '44444444-4444-4444-8444-444444444444',
    aal,
    amr: [{ method: 'otp', timestamp: nowSec - 60 }],
    mfaVerified: aal === 'aal2',
    mfaEnrolled: false,
    email: 'buyer@example.com',
    emailVerified: true,
    phone: '+919800000099',
    phoneVerified: true,
    provisioned: true,
    needsConsent: false,
    status: 'ACTIVE',
    primaryIntent: 'BUYER',
    sellerAccessGranted: false,
    platformRoles,
    platformPermissions: platformPermissionsForRoles(platformRoles),
    issuedAt: nowSec - 60,
    ...overrides,
  };
}
