import { describe, expect, it } from 'vitest';

import {
  ALL_PERMISSIONS,
  ALL_PLATFORM_PERMISSIONS,
  canManageMemberRole,
  hasLegacyOrganisationPermission,
  hasOrganisationPermission,
  hasPlatformPermission,
  isRecentlyAuthenticated,
  isStepUpSatisfied,
  LEGACY_PERMISSIONS,
  ORGANISATION_ROLE_PERMISSIONS,
  PERMISSIONS,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLE_PERMISSIONS,
  platformPermissionsForRoles,
  requiresStepUp,
  STEP_UP_ACTIONS,
} from '../src/index.js';

const ORG_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER'] as const;
const PLATFORM_ROLES = ['SUPPORT', 'MODERATOR', 'FINANCE', 'SUPER_ADMIN'] as const;

/** Rendered role → permission matrix; any change to grants shows up in the snapshot diff. */
function renderMatrix<R extends string, P extends string>(
  roles: readonly R[],
  permissions: readonly P[],
  grants: Readonly<Record<R, readonly P[]>>,
): string {
  const header = ['permission'.padEnd(32), ...roles.map((role) => role.padEnd(11))].join(' ');
  const rows = permissions.map((permission) =>
    [permission.padEnd(32), ...roles.map((role) => (grants[role].includes(permission) ? '✓' : '·').padEnd(11))].join(' '),
  );
  return [header, ...rows].join('\n');
}

describe('organisation permission matrix (Plan 01 §5.4)', () => {
  it('matches the snapshot', () => {
    expect(renderMatrix(ORG_ROLES, ALL_PERMISSIONS, ORGANISATION_ROLE_PERMISSIONS)).toMatchSnapshot();
  });

  it('transcribes the plan table exactly', () => {
    // Columns: OWNER ADMIN MANAGER OPERATIONS VIEWER
    const plan: Record<string, string> = {
      'workspace:manage': 'XX...',
      'workspace:transfer_ownership': 'X....',
      'workspace:delete': 'X....',
      'member:read': 'XXXXX',
      'member:manage': 'XX...',
      'audit:read': 'XX...',
      'seller_profile:read': 'XXXXX',
      'seller_profile:manage': 'XX...',
      'payout_account:manage': 'X....',
      'product:read': 'XXXXX',
      'product:write': 'XXX..',
      'product:submit': 'XXX..',
      'media:upload': 'XXX..',
      'batch:read': 'XXXXX',
      'batch:write': 'XXX..',
      'batch:submit': 'XXX..',
      'batch:manage': 'XXX..',
      'batch:publish': 'XX...',
      'batch:cancel': 'X....',
      'preorder:read': 'XXXXX',
      'preorder:read_pii': 'XX...',
      'dispatch:manage': 'XXX..',
      'dispatch:export': 'XX.X.',
      'finance:read': 'XX.X.',
      'grievance:respond': 'XXX..',
      'billing:read': 'XX...',
      'billing:manage': 'XX...',
    };
    expect(Object.keys(plan).sort()).toEqual([...ALL_PERMISSIONS].sort());
    for (const [permission, row] of Object.entries(plan)) {
      ORG_ROLES.forEach((role, index) => {
        expect(hasOrganisationPermission(role, permission as (typeof ALL_PERMISSIONS)[number]), `${role} ${permission}`).toBe(
          row[index] === 'X',
        );
      });
    }
  });

  it('OPERATIONS never sees buyer PII in-app (A1-4)', () => {
    expect(hasOrganisationPermission('OPERATIONS', PERMISSIONS.PREORDER_READ_PII)).toBe(false);
  });

  it('member:manage scope: ADMIN cannot touch OWNER/ADMIN, nobody targets OWNER', () => {
    expect(canManageMemberRole('OWNER', 'ADMIN')).toBe(true);
    expect(canManageMemberRole('OWNER', 'OWNER')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'MANAGER')).toBe(true);
    expect(canManageMemberRole('MANAGER', 'VIEWER')).toBe(false);
  });
});

describe('platform permission matrix (Plan 01 §5.4, Plan 02 A1-5)', () => {
  it('matches the snapshot', () => {
    expect(renderMatrix(PLATFORM_ROLES, ALL_PLATFORM_PERMISSIONS, PLATFORM_ROLE_PERMISSIONS)).toMatchSnapshot();
  });

  it('keeps money execution with FINANCE only (separation of duties)', () => {
    expect(hasPlatformPermission(['SUPER_ADMIN'], PLATFORM_PERMISSIONS.REFUND_EXECUTE)).toBe(false);
    expect(hasPlatformPermission(['SUPER_ADMIN'], PLATFORM_PERMISSIONS.PAYOUT_APPROVE)).toBe(false);
    expect(hasPlatformPermission(['FINANCE'], PLATFORM_PERMISSIONS.PAYOUT_APPROVE)).toBe(true);
  });

  it('unions grants for several roles in catalogue order', () => {
    expect(platformPermissionsForRoles([])).toEqual([]);
    const union = platformPermissionsForRoles(['SUPPORT', 'FINANCE']);
    expect(union).toContain(PLATFORM_PERMISSIONS.GRIEVANCE_MANAGE);
    expect(union).toContain(PLATFORM_PERMISSIONS.REFUND_EXECUTE);
    expect(new Set(union).size).toBe(union.length);
  });
});

describe('step-up (Plan 01 §7.2, Plan 02 A1-6)', () => {
  const now = 1_800_000_000;

  it('lists the A1-6 actions', () => {
    expect(STEP_UP_ACTIONS).toMatchSnapshot();
    for (const permission of [
      PERMISSIONS.PAYOUT_ACCOUNT_MANAGE,
      PERMISSIONS.BATCH_CANCEL,
      PERMISSIONS.DISPATCH_EXPORT,
      PLATFORM_PERMISSIONS.PAYOUT_APPROVE,
      PLATFORM_PERMISSIONS.REFUND_EXECUTE,
      PLATFORM_PERMISSIONS.SELLER_MANAGE,
      PLATFORM_PERMISSIONS.BATCH_INTERVENE,
    ]) {
      expect(requiresStepUp(permission), permission).toBe(true);
    }
    expect(requiresStepUp(PERMISSIONS.MEMBER_MANAGE)).toBe(false);
    expect(requiresStepUp(PERMISSIONS.BATCH_WRITE)).toBe(false);
  });

  it('needs aal2 and a TOTP verification within the window', () => {
    const fresh = [{ method: 'totp', timestamp: now - 120 }, { method: 'otp', timestamp: now - 3000 }];
    expect(isStepUpSatisfied({ aal: 'aal2', amr: fresh }, now)).toBe(true);
    expect(isStepUpSatisfied({ aal: 'aal1', amr: fresh }, now)).toBe(false);
    expect(isStepUpSatisfied({ aal: 'aal2', amr: [{ method: 'totp', timestamp: now - 301 }] }, now)).toBe(false);
    expect(isStepUpSatisfied({ aal: 'aal2', amr: [{ method: 'otp', timestamp: now }] }, now)).toBe(false);
    expect(isStepUpSatisfied({ aal: 'aal2', amr: [{ method: 'totp', timestamp: now - 500 }] }, now, 600)).toBe(true);
  });

  it('recent auth accepts any method within 600 s', () => {
    expect(isRecentlyAuthenticated({ amr: [{ method: 'otp', timestamp: now - 599 }] }, now)).toBe(true);
    expect(isRecentlyAuthenticated({ amr: [{ method: 'otp', timestamp: now - 601 }] }, now)).toBe(false);
    expect(isRecentlyAuthenticated({ amr: [] }, now)).toBe(false);
  });
});

describe('legacy catalogue', () => {
  it('still answers the mock UI questions', () => {
    expect(hasLegacyOrganisationPermission('RESEARCHER', LEGACY_PERMISSIONS.CAMPAIGN_WRITE)).toBe(true);
    expect(hasLegacyOrganisationPermission('VIEWER', LEGACY_PERMISSIONS.CAMPAIGN_WRITE)).toBe(false);
  });
});
