import { z } from 'zod';

/**
 * Organisation (seller workspace) roles — Plan 01 §5.4 / K-8.
 * Migration map from the research catalogue: RESEARCHER → MANAGER, ANALYST → OPERATIONS.
 */
export const ORGANISATION_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER'] as const;
export const organisationRoleSchema = z.enum(ORGANISATION_ROLES);
export type OrganisationRole = z.infer<typeof organisationRoleSchema>;

export const ORGANISATION_ROLE_LABELS: Readonly<Record<OrganisationRole, string>> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MANAGER: 'Batch manager',
  OPERATIONS: 'Operations',
  VIEWER: 'Viewer',
};

/** Roles an invitation may carry. Nobody is invited as OWNER (ownership transfer is a step-up flow). */
export const invitableOrganisationRoleSchema = organisationRoleSchema.exclude(['OWNER']);
export type InvitableOrganisationRole = z.infer<typeof invitableOrganisationRoleSchema>;

/** Platform (staff) roles — values unchanged from the research contracts. */
export const PLATFORM_ROLES = ['SUPPORT', 'MODERATOR', 'FINANCE', 'SUPER_ADMIN'] as const;
export const platformRoleSchema = z.enum(PLATFORM_ROLES);
export type PlatformRole = z.infer<typeof platformRoleSchema>;

export const userStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'PENDING_DELETION', 'DELETED']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const userIntentSchema = z.enum(['BUYER', 'SELLER']);
export type UserIntent = z.infer<typeof userIntentSchema>;

export const membershipStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'REMOVED']);
export type MembershipStatus = z.infer<typeof membershipStatusSchema>;

/** Supabase Auth assurance level (JWT `aal`). */
export const authenticatorAssuranceLevelSchema = z.enum(['aal1', 'aal2']);
export type AuthenticatorAssuranceLevel = z.infer<typeof authenticatorAssuranceLevelSchema>;

export const signupMethodSchema = z.enum(['phone_otp', 'email_otp', 'google']);
export type SignupMethod = z.infer<typeof signupMethodSchema>;

export const dataRequestTypeSchema = z.enum(['ACCESS', 'CORRECTION', 'ERASURE', 'GRIEVANCE', 'NOMINATION']);
export type DataRequestType = z.infer<typeof dataRequestTypeSchema>;

export const dataRequestStatusSchema = z.enum([
  'RECEIVED',
  'PENDING_BLOCKERS',
  'IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
]);
export type DataRequestStatus = z.infer<typeof dataRequestStatusSchema>;
