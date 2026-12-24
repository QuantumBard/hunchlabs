import type { PlatformRole, StaffApprovalKind, StaffApprovalStatus } from '@hunchlabs/contracts';

/**
 * Maker-checker rules for staff approvals (Plan 01 §4.1 recovery, §5.4 SUPER_ADMIN grants).
 * Pure so the API and tests share one definition.
 */

/** Grants of these roles need a second SUPER_ADMIN to approve. */
export const ROLES_REQUIRING_APPROVAL: ReadonlySet<PlatformRole> = new Set<PlatformRole>(['SUPER_ADMIN']);

export function grantNeedsApproval(role: PlatformRole): boolean {
  return ROLES_REQUIRING_APPROVAL.has(role);
}

export type DecisionRefusal =
  | { code: 'MAKER_CHECKER_VIOLATION'; message: string }
  | { code: 'INVALID_STATE_TRANSITION'; message: string }
  | { code: 'PERMISSION_DENIED'; message: string };

export interface ApprovalForDecision {
  kind: StaffApprovalKind;
  status: StaffApprovalStatus;
  requestedById: string;
  targetUserId: string;
}

export interface Decider {
  userId: string;
  platformRoles: readonly PlatformRole[];
}

/**
 * Why `decider` may not approve `request` (null = allowed). The approver must differ from the
 * requester and from the target; recovery approvals need a SUPER_ADMIN (Plan 01 §5.4).
 */
export function approvalRefusal(request: ApprovalForDecision, decider: Decider): DecisionRefusal | null {
  if (request.status !== 'PENDING') {
    return { code: 'INVALID_STATE_TRANSITION', message: `This request is ${request.status.toLowerCase()} and can no longer be approved.` };
  }
  if (request.requestedById === decider.userId) {
    return { code: 'MAKER_CHECKER_VIOLATION', message: 'A second staff member must approve a request you raised.' };
  }
  if (request.targetUserId === decider.userId) {
    return { code: 'MAKER_CHECKER_VIOLATION', message: 'You cannot approve a request about your own account.' };
  }
  if (request.kind === 'ACCOUNT_RECOVERY' && !decider.platformRoles.includes('SUPER_ADMIN')) {
    return { code: 'PERMISSION_DENIED', message: 'Only a SUPER_ADMIN can approve account recovery.' };
  }
  return null;
}

/** Rejecting is open to any holder of the permission; the requester's own rejection is a cancel. */
export function rejectionOutcome(request: ApprovalForDecision, decider: Decider): 'REJECTED' | 'CANCELLED' | DecisionRefusal {
  if (request.status !== 'PENDING') {
    return { code: 'INVALID_STATE_TRANSITION', message: `This request is ${request.status.toLowerCase()} already.` };
  }
  return request.requestedById === decider.userId ? 'CANCELLED' : 'REJECTED';
}

/** Folded status: a PENDING request past `expiresAt` reads as EXPIRED. */
export function effectiveStatus(status: StaffApprovalStatus, expiresAt: Date, now: Date): StaffApprovalStatus {
  return status === 'PENDING' && expiresAt.getTime() <= now.getTime() ? 'EXPIRED' : status;
}
