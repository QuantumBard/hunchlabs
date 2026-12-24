import { z } from 'zod';

import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import { invitationSchema, memberSchema } from './memberships.js';
import { invitableOrganisationRoleSchema, organisationRoleSchema } from './roles.js';

/**
 * Team management read models (Plan 01 §5.3, §15.3): `GET /v1/organisations/:id/members` and
 * `GET /v1/organisations/:id/invitations`. Extends the base `memberSchema`/`invitationSchema`.
 */

/** What the caller may do on the team page (the API enforces the same rules). */
export const teamViewerSchema = z.object({
  membershipId: uuidSchema,
  role: organisationRoleSchema,
  permissions: z.array(z.string()),
  canManageMembers: z.boolean(),
  /** Roles the caller may invite or assign (ADMIN: MANAGER/OPERATIONS/VIEWER; OWNER: + ADMIN). */
  assignableRoles: z.array(invitableOrganisationRoleSchema),
  canTransferOwnership: z.boolean(),
});
export type TeamViewerDto = z.infer<typeof teamViewerSchema>;

export const teamMemberSchema = memberSchema.extend({
  roleLabel: z.string(),
  isCurrentUser: z.boolean(),
  /** The caller may change this member's role or remove them. */
  manageable: z.boolean(),
});
export type TeamMemberDto = z.infer<typeof teamMemberSchema>;

/** `GET /v1/organisations/:id/members` */
export const teamMemberListSchema = z.object({
  members: z.array(teamMemberSchema),
  viewer: teamViewerSchema,
});
export type TeamMemberListDto = z.infer<typeof teamMemberListSchema>;

export const invitationStatusSchema = z.enum(['PENDING', 'EXPIRED', 'ACCEPTED', 'REVOKED']);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

export const teamInvitationSchema = invitationSchema.extend({
  status: invitationStatusSchema,
  roleLabel: z.string(),
  sendCount: z.number().int().positive(),
  /** Full address, only for callers with `member:manage`; otherwise null. */
  email: z.string().nullable(),
  /** The caller may resend or revoke it. */
  manageable: z.boolean(),
});
export type TeamInvitationDto = z.infer<typeof teamInvitationSchema>;

/** `GET /v1/organisations/:id/invitations` (pending first, then the last 30 days of history). */
export const teamInvitationListSchema = z.object({
  invitations: z.array(teamInvitationSchema),
});
export type TeamInvitationListDto = z.infer<typeof teamInvitationListSchema>;

/** `POST …/invitations` and `POST …/invitations/:invitationId/resend` */
export const invitationSentSchema = z.object({
  invitation: teamInvitationSchema,
  /**
   * Local stack only (null in hosted environments): the accept link, so e2e tests and local
   * development work without reading the e-mail.
   */
  devAcceptUrl: z.string().url().nullable(),
});
export type InvitationSentDto = z.infer<typeof invitationSentSchema>;

/** `POST /v1/invitations/accept` result. */
export const invitationAcceptedSchema = z.object({
  membershipId: uuidSchema,
  organisationId: uuidSchema,
  organisationSlug: z.string(),
  organisationName: z.string(),
  role: organisationRoleSchema,
  acceptedAt: isoDateTimeSchema,
});
export type InvitationAcceptedDto = z.infer<typeof invitationAcceptedSchema>;

/** `POST /v1/organisations/:id/ownership-transfer` result (the previous owner becomes ADMIN). */
export const ownershipTransferredSchema = z.object({
  organisationId: uuidSchema,
  newOwnerMembershipId: uuidSchema,
  previousOwnerMembershipId: uuidSchema,
});
export type OwnershipTransferredDto = z.infer<typeof ownershipTransferredSchema>;
