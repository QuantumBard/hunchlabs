/** Audit actions written by the admin-identity module (`audit_logs.action`). */
export const ADMIN_AUDIT_ACTIONS = {
  USERS_SEARCHED: 'admin.users.searched',
  USER_VIEWED: 'admin.user.viewed',
  USER_PII_REVEALED: 'admin.user.pii_revealed',
  USER_SUSPENDED: 'admin.user.suspended',
  USER_REACTIVATED: 'admin.user.reactivated',
  USER_RECOVERED: 'admin.user.recovered',
  USER_MFA_RESET: 'admin.user.mfa_reset',
  STAFF_LISTED: 'admin.staff.listed',
  ROLE_GRANTED: 'admin.staff.role_granted',
  ROLE_REVOKED: 'admin.staff.role_revoked',
  APPROVALS_LISTED: 'admin.approvals.listed',
  APPROVAL_REQUESTED: 'admin.approval.requested',
  APPROVAL_APPROVED: 'admin.approval.approved',
  APPROVAL_REJECTED: 'admin.approval.rejected',
  APPROVAL_CANCELLED: 'admin.approval.cancelled',
  APPROVAL_EXPIRED: 'admin.approval.expired',
  AUDIT_READ: 'admin.audit.read',
  AUDIT_TRAIL_READ: 'admin.audit.trail_read',
} as const;

export const APPROVAL_RESOURCE_TYPE = 'StaffApprovalRequest';
export const USER_RESOURCE_TYPE = 'User';
export const ROLE_ASSIGNMENT_RESOURCE_TYPE = 'PlatformRoleAssignment';

/** DI tokens owned by this module. */
export const STAFF_APPROVAL_STORE = Symbol('STAFF_APPROVAL_STORE');
export const AUTH_ADMIN_PORT = Symbol('AUTH_ADMIN_PORT');
export const STAFF_SESSION_LIMITS_TOKEN = Symbol('STAFF_SESSION_LIMITS');
