import type { PlatformRole } from '@hunchlabs/contracts';

/**
 * Platform (staff) permission catalogue — Plan 01 §5.4 platform table, Plan 02 §15.1 A1-5.
 * Every staff route also requires aal2 (MfaGuard). Maker-checker actions (refund execution,
 * payout approval, account recovery) additionally require approver ≠ requester at the use case.
 */
export const PLATFORM_PERMISSIONS = {
  USER_READ: 'admin.user:read',
  USER_PII_REVEAL: 'admin.user:pii_reveal',
  USER_SUSPEND: 'admin.user:suspend',
  USER_RECOVER: 'admin.user:recover',
  DPR_MANAGE: 'admin.dpr:manage',
  STAFF_MANAGE: 'admin.staff:manage',
  FLAGS_MANAGE: 'admin.flags:manage',
  AUDIT_READ: 'admin.audit:read',
  MODERATION_DECIDE: 'admin.moderation:decide',
  RISK_DECIDE: 'admin.risk:decide',
  SELLER_MANAGE: 'admin.seller:manage',
  BATCH_INTERVENE: 'admin.batch:intervene',
  CATALOG_MANAGE: 'admin.catalog:manage',
  GRIEVANCE_MANAGE: 'admin.grievance:manage',
  FINANCE_READ: 'admin.finance:read',
  REFUND_EXECUTE: 'admin.refund:execute',
  PAYOUT_APPROVE: 'admin.payout:approve',
} as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS];

export const ALL_PLATFORM_PERMISSIONS: readonly PlatformPermission[] = Object.freeze(Object.values(PLATFORM_PERMISSIONS));

const A = PLATFORM_PERMISSIONS;

/**
 * Default grants per platform role. Note FINANCE alone executes refunds and approves payouts;
 * SUPER_ADMIN does not (separation of duties, Plan 01 §5.4).
 */
export const PLATFORM_ROLE_PERMISSIONS: Readonly<Record<PlatformRole, readonly PlatformPermission[]>> = Object.freeze({
  SUPPORT: [A.USER_READ, A.USER_PII_REVEAL, A.USER_RECOVER, A.DPR_MANAGE, A.GRIEVANCE_MANAGE],
  MODERATOR: [A.USER_READ, A.MODERATION_DECIDE, A.RISK_DECIDE, A.SELLER_MANAGE, A.BATCH_INTERVENE, A.CATALOG_MANAGE],
  FINANCE: [A.USER_READ, A.USER_PII_REVEAL, A.FINANCE_READ, A.REFUND_EXECUTE, A.PAYOUT_APPROVE],
  SUPER_ADMIN: [
    A.USER_READ,
    A.USER_PII_REVEAL,
    A.USER_SUSPEND,
    A.USER_RECOVER,
    A.DPR_MANAGE,
    A.STAFF_MANAGE,
    A.FLAGS_MANAGE,
    A.AUDIT_READ,
    A.MODERATION_DECIDE,
    A.RISK_DECIDE,
    A.SELLER_MANAGE,
    A.BATCH_INTERVENE,
    A.CATALOG_MANAGE,
    A.GRIEVANCE_MANAGE,
    A.FINANCE_READ,
  ],
});

/** Union of grants for a set of roles, in catalogue order, without duplicates. */
export function platformPermissionsForRoles(roles: readonly PlatformRole[]): readonly PlatformPermission[] {
  const granted = new Set<PlatformPermission>(roles.flatMap((role) => PLATFORM_ROLE_PERMISSIONS[role]));
  return ALL_PLATFORM_PERMISSIONS.filter((permission) => granted.has(permission));
}

export function hasPlatformPermission(roles: readonly PlatformRole[], permission: PlatformPermission): boolean {
  return roles.some((role) => PLATFORM_ROLE_PERMISSIONS[role].includes(permission));
}

export function isPlatformPermission(value: string): value is PlatformPermission {
  return (ALL_PLATFORM_PERMISSIONS as readonly string[]).includes(value);
}

/** `admin.user:recover`: SUPPORT requests, SUPER_ADMIN approves (second approver). */
export const MAKER_CHECKER_PLATFORM_PERMISSIONS: readonly PlatformPermission[] = [
  A.USER_RECOVER,
  A.REFUND_EXECUTE,
  A.PAYOUT_APPROVE,
];
