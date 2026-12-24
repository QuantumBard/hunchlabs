import { canManageMemberRole, hasOrganisationPermission, MEMBER_REMOVAL_STEP_UP_ROLES } from '@hunchlabs/auth';
import type { InvitableOrganisationRole, InvitationStatus, OrganisationRole } from '@hunchlabs/contracts';

/**
 * Team rules (Plan 01 §5.3, §5.4) as pure functions, so the matrix is unit-tested without a database.
 * The API services call these; the web shows controls from the same answers (`viewer`, `manageable`).
 */

export const INVITABLE_ROLES: readonly InvitableOrganisationRole[] = ['ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER'];

/** Roles the caller may invite or assign. Nobody assigns OWNER (ownership transfer is separate). */
export function assignableRoles(actorRole: OrganisationRole): InvitableOrganisationRole[] {
  return INVITABLE_ROLES.filter((role) => canManageMemberRole(actorRole, role));
}

export function canInvite(actorRole: OrganisationRole, role: InvitableOrganisationRole): boolean {
  return canManageMemberRole(actorRole, role);
}

export type RoleChangeVerdict = 'ok' | 'unchanged' | 'self' | 'forbidden';

/** Both the member's current role and the new role must be within the caller's scope. */
export function roleChangeVerdict(input: {
  actorRole: OrganisationRole;
  actorUserId: string;
  targetUserId: string;
  targetRole: OrganisationRole;
  newRole: OrganisationRole;
}): RoleChangeVerdict {
  if (input.actorUserId === input.targetUserId) return 'self';
  if (!canManageMemberRole(input.actorRole, input.targetRole) || !canManageMemberRole(input.actorRole, input.newRole)) {
    return 'forbidden';
  }
  return input.targetRole === input.newRole ? 'unchanged' : 'ok';
}

export type RemovalVerdict = 'leave' | 'remove' | 'remove_with_step_up' | 'last_owner' | 'forbidden';

/**
 * Leaving is always allowed except for the last ACTIVE owner. Removing someone else needs
 * `member:manage` within scope; removing an ADMIN/OWNER membership needs step-up.
 */
export function removalVerdict(input: {
  actorRole: OrganisationRole;
  actorUserId: string;
  targetUserId: string;
  targetRole: OrganisationRole;
  activeOwnerCount: number;
}): RemovalVerdict {
  if (input.actorUserId === input.targetUserId) {
    return input.targetRole === 'OWNER' && input.activeOwnerCount <= 1 ? 'last_owner' : 'leave';
  }
  if (!hasOrganisationPermission(input.actorRole, 'member:manage') || !canManageMemberRole(input.actorRole, input.targetRole)) {
    return 'forbidden';
  }
  return MEMBER_REMOVAL_STEP_UP_ROLES.includes(input.targetRole) ? 'remove_with_step_up' : 'remove';
}

/**
 * An expired invitation that the system closed (to free the one-open-invitation-per-email slot) has
 * `revokedAt` set but no `revokedById`; it still reads as EXPIRED.
 */
export function invitationStatus(
  invitation: { acceptedAt: Date | null; revokedAt: Date | null; revokedById?: string | null; expiresAt: Date },
  now: Date = new Date(),
): InvitationStatus {
  if (invitation.acceptedAt) return 'ACCEPTED';
  if (invitation.revokedAt) {
    const closedOnExpiry = !invitation.revokedById && invitation.revokedAt.getTime() >= invitation.expiresAt.getTime();
    return closedOnExpiry ? 'EXPIRED' : 'REVOKED';
  }
  return invitation.expiresAt.getTime() <= now.getTime() ? 'EXPIRED' : 'PENDING';
}

/** `m***@korafoods.in`; short local parts keep only their first character. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.charAt(0)}***@${domain}`;
}
