import { PERMISSIONS, type Permission } from './permissions.js';
import { PLATFORM_PERMISSIONS, type PlatformPermission } from './platform.js';

/** Fresh MFA window for ⬆ actions (Plan 01 §7.2, Plan 02 A1-6). Overridable via `STEP_UP_MAX_AGE_SEC`. */
export const DEFAULT_STEP_UP_MAX_AGE_SEC = 300;
/** Recent primary-auth window for buyer-sensitive actions (`RecentAuthGuard`). */
export const DEFAULT_RECENT_AUTH_MAX_AGE_SEC = 600;

/**
 * Named step-up actions (Plan 01 §5.4 ⬆ column + Plan 02 §15.1 A1-6). Use the name with
 * `@RequireStepUp()` in the API so audits and tests can refer to the action, not the route.
 */
export const STEP_UP_ACTIONS = {
  TRANSFER_OWNERSHIP: PERMISSIONS.WORKSPACE_TRANSFER_OWNERSHIP,
  DELETE_WORKSPACE: PERMISSIONS.WORKSPACE_DELETE,
  /** Only when the removed membership is OWNER/ADMIN (`MEMBER_REMOVAL_STEP_UP_ROLES`). */
  REMOVE_PRIVILEGED_MEMBER: PERMISSIONS.MEMBER_MANAGE,
  CHANGE_PAYOUT_ACCOUNT: PERMISSIONS.PAYOUT_ACCOUNT_MANAGE,
  CANCEL_BATCH: PERMISSIONS.BATCH_CANCEL,
  EXPORT_MANIFEST_PII: PERMISSIONS.DISPATCH_EXPORT,
  REVEAL_USER_PII: PLATFORM_PERMISSIONS.USER_PII_REVEAL,
  SUSPEND_USER: PLATFORM_PERMISSIONS.USER_SUSPEND,
  RECOVER_USER: PLATFORM_PERMISSIONS.USER_RECOVER,
  MANAGE_STAFF: PLATFORM_PERMISSIONS.STAFF_MANAGE,
  MANAGE_FLAGS: PLATFORM_PERMISSIONS.FLAGS_MANAGE,
  /** Includes suspending a seller. */
  MANAGE_SELLER: PLATFORM_PERMISSIONS.SELLER_MANAGE,
  /** Includes force-failing or force-cancelling a batch. */
  INTERVENE_BATCH: PLATFORM_PERMISSIONS.BATCH_INTERVENE,
  EXECUTE_MANUAL_REFUND: PLATFORM_PERMISSIONS.REFUND_EXECUTE,
  APPROVE_PAYOUT: PLATFORM_PERMISSIONS.PAYOUT_APPROVE,
} as const satisfies Record<string, Permission | PlatformPermission>;

export type StepUpAction = keyof typeof STEP_UP_ACTIONS;

/** Permissions that always need step-up (member:manage is conditional and excluded). */
export const STEP_UP_PERMISSIONS: ReadonlySet<Permission | PlatformPermission> = new Set(
  Object.entries(STEP_UP_ACTIONS)
    .filter(([action]) => action !== 'REMOVE_PRIVILEGED_MEMBER')
    .map(([, permission]) => permission),
);

export function requiresStepUp(permission: Permission | PlatformPermission): boolean {
  return STEP_UP_PERMISSIONS.has(permission);
}
