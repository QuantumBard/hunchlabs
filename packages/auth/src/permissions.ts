import type { OrganisationRole } from '@hunchlabs/contracts';

/**
 * Organisation (seller workspace) permission catalogue — Plan 01 §5.4, names from Plan 02 §15.1
 * A1-3 adopted verbatim. Deny by default: a permission not granted below is refused. Buyer-owned
 * resources (own pre-orders, addresses, profile) use ownership checks, not permissions.
 */
export const PERMISSIONS = {
  WORKSPACE_MANAGE: 'workspace:manage',
  WORKSPACE_TRANSFER_OWNERSHIP: 'workspace:transfer_ownership',
  WORKSPACE_DELETE: 'workspace:delete',
  MEMBER_READ: 'member:read',
  MEMBER_MANAGE: 'member:manage',
  AUDIT_READ: 'audit:read',
  SELLER_PROFILE_READ: 'seller_profile:read',
  SELLER_PROFILE_MANAGE: 'seller_profile:manage',
  PAYOUT_ACCOUNT_MANAGE: 'payout_account:manage',
  PRODUCT_READ: 'product:read',
  PRODUCT_WRITE: 'product:write',
  PRODUCT_SUBMIT: 'product:submit',
  MEDIA_UPLOAD: 'media:upload',
  BATCH_READ: 'batch:read',
  BATCH_WRITE: 'batch:write',
  BATCH_SUBMIT: 'batch:submit',
  BATCH_MANAGE: 'batch:manage',
  BATCH_PUBLISH: 'batch:publish',
  BATCH_CANCEL: 'batch:cancel',
  /** Aggregates and masked buyer fields only. */
  PREORDER_READ: 'preorder:read',
  PREORDER_READ_PII: 'preorder:read_pii',
  DISPATCH_MANAGE: 'dispatch:manage',
  /** Manifest/labels with buyer PII (step-up, audited). */
  DISPATCH_EXPORT: 'dispatch:export',
  FINANCE_READ: 'finance:read',
  GRIEVANCE_RESPOND: 'grievance:respond',
  BILLING_READ: 'billing:read',
  BILLING_MANAGE: 'billing:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.freeze(Object.values(PERMISSIONS));

const P = PERMISSIONS;

const READ_ONLY: readonly Permission[] = [
  P.MEMBER_READ,
  P.SELLER_PROFILE_READ,
  P.PRODUCT_READ,
  P.BATCH_READ,
  P.PREORDER_READ,
];

/** Default grants per role (Plan 01 §5.4 matrix; snapshot-tested). */
export const ORGANISATION_ROLE_PERMISSIONS: Readonly<Record<OrganisationRole, readonly Permission[]>> = Object.freeze({
  OWNER: ALL_PERMISSIONS,
  ADMIN: ALL_PERMISSIONS.filter(
    (permission) =>
      permission !== P.WORKSPACE_TRANSFER_OWNERSHIP &&
      permission !== P.WORKSPACE_DELETE &&
      permission !== P.PAYOUT_ACCOUNT_MANAGE &&
      permission !== P.BATCH_CANCEL,
  ),
  MANAGER: [
    ...READ_ONLY,
    P.PRODUCT_WRITE,
    P.PRODUCT_SUBMIT,
    P.MEDIA_UPLOAD,
    P.BATCH_WRITE,
    P.BATCH_SUBMIT,
    P.BATCH_MANAGE,
    P.DISPATCH_MANAGE,
    P.GRIEVANCE_RESPOND,
  ],
  OPERATIONS: [...READ_ONLY, P.DISPATCH_EXPORT, P.FINANCE_READ],
  VIEWER: READ_ONLY,
});

export function permissionsForRole(role: OrganisationRole): readonly Permission[] {
  return ORGANISATION_ROLE_PERMISSIONS[role];
}

export function hasOrganisationPermission(role: OrganisationRole, permission: Permission): boolean {
  return ORGANISATION_ROLE_PERMISSIONS[role].includes(permission);
}

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

/**
 * `member:manage` scope (Plan 01 §5.3/§5.4): ADMIN may only invite, re-role or remove
 * MANAGER/OPERATIONS/VIEWER; nobody invites or promotes to OWNER (ownership transfer is a
 * separate step-up flow); only an OWNER may manage ADMINs.
 */
export function canManageMemberRole(actorRole: OrganisationRole, targetRole: OrganisationRole): boolean {
  if (!hasOrganisationPermission(actorRole, P.MEMBER_MANAGE)) return false;
  if (targetRole === 'OWNER') return false;
  if (actorRole === 'OWNER') return true;
  return targetRole !== 'ADMIN';
}

/** Removing an OWNER or ADMIN membership requires step-up (Plan 01 §5.4). */
export const MEMBER_REMOVAL_STEP_UP_ROLES: readonly OrganisationRole[] = ['OWNER', 'ADMIN'];
