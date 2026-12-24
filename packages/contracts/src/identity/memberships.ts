import { z } from 'zod';

import { emailSchema, isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import {
  invitableOrganisationRoleSchema,
  membershipStatusSchema,
  organisationRoleSchema,
} from './roles.js';

/** `POST /v1/organisations/:id/invitations` (Plan 01 §5.3). */
export const createInvitationSchema = z
  .object({
    email: emailSchema,
    role: invitableOrganisationRoleSchema,
  })
  .strict();
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const invitationSchema = z.object({
  id: uuidSchema,
  organisationId: uuidSchema,
  emailMasked: z.string(),
  role: organisationRoleSchema,
  invitedById: uuidSchema,
  expiresAt: isoDateTimeSchema,
  acceptedAt: isoDateTimeSchema.nullable(),
  revokedAt: isoDateTimeSchema.nullable(),
  lastSentAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type InvitationDto = z.infer<typeof invitationSchema>;

/** `GET /v1/invitations/preview?token=` — public, masked. */
export const invitationPreviewQuerySchema = z
  .object({ token: z.string().min(32).max(128) })
  .strict();
export const invitationPreviewSchema = z.object({
  organisationName: z.string(),
  roleLabel: z.string(),
  emailMasked: z.string(),
  expiresAt: isoDateTimeSchema,
});
export type InvitationPreviewDto = z.infer<typeof invitationPreviewSchema>;

/** `POST /v1/invitations/accept` */
export const acceptInvitationSchema = z.object({ token: z.string().min(32).max(128) }).strict();
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const memberSchema = z.object({
  membershipId: uuidSchema,
  userId: uuidSchema,
  name: z.string().nullable(),
  emailMasked: z.string().nullable(),
  role: organisationRoleSchema,
  status: membershipStatusSchema,
  joinedAt: isoDateTimeSchema.nullable(),
});
export type MemberDto = z.infer<typeof memberSchema>;

/** `PATCH /v1/organisations/:id/members/:membershipId` */
export const updateMemberSchema = z.object({ role: invitableOrganisationRoleSchema }).strict();
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

/** `POST /v1/organisations/:id/ownership-transfer` (step-up). */
export const ownershipTransferSchema = z.object({ toMembershipId: uuidSchema }).strict();
export type OwnershipTransferInput = z.infer<typeof ownershipTransferSchema>;
