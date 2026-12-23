import { ORGANISATION_ROLE_PERMISSIONS, type TenantContext } from '@hunchlabs/auth';
import type { OrganisationRole } from '@hunchlabs/contracts';

export function buildTestTenantContext(
  overrides: Partial<TenantContext> & { role?: OrganisationRole } = {},
): TenantContext {
  const role: OrganisationRole = overrides.role ?? 'OWNER';
  return {
    organisationId: overrides.organisationId ?? '11111111-1111-4111-8111-111111111111',
    userId: overrides.userId ?? '22222222-2222-4222-8222-222222222222',
    role,
    permissions: overrides.permissions ?? ORGANISATION_ROLE_PERMISSIONS[role],
  };
}
