import { z } from 'zod';

import { auditLogEntrySchema, auditLogQuerySchema } from '../admin/index.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { emailSchema, isoDateTimeSchema, phoneE164Schema, uuidSchema } from '../common/primitives.js';
import { authenticatorAssuranceLevelSchema, organisationRoleSchema, platformRoleSchema, userStatusSchema } from '../identity/roles.js';

/**
 * Staff identity administration (Plan 01 §5.4 platform table, §7.3, T16): `/v1/admin/users*`,
 * `/v1/admin/staff*`, `/v1/admin/recovery-requests*`, `/v1/admin/audit-logs*`, `/v1/admin/session`.
 * Every route requires a platform role and an aal2 session; PII is masked unless the caller
 * holds `admin.user:pii_reveal` and asks for it with a reason (audited, step-up).
 */

/** Every staff decision carries a reason that lands in `audit_logs.reason` (≤ 500 chars). */
export const staffReasonSchema = z.string().trim().min(10, 'Give a reason of at least 10 characters').max(500);

const queryBooleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

// ---------- Session — GET /v1/admin/session ----------

/** Staff session limits (Plan 01 §4.4 / §7.3): 12 h absolute, 60 min idle. */
export const STAFF_SESSION_LIMITS = { maxAgeSec: 12 * 60 * 60, idleSec: 60 * 60 } as const;

export const staffSessionSchema = z.object({
  userId: uuidSchema,
  email: z.string().nullable(),
  roles: z.array(platformRoleSchema),
  permissions: z.array(z.string()),
  aal: authenticatorAssuranceLevelSchema,
  sessionStartedAt: isoDateTimeSchema.nullable(),
  /** Absolute end of this staff session (start + 12 h). */
  sessionExpiresAt: isoDateTimeSchema.nullable(),
  idleTimeoutSec: z.number().int().positive(),
  /** Until when ⬆ actions pass without a fresh TOTP prompt (null = step-up needed now). */
  stepUpFreshUntil: isoDateTimeSchema.nullable(),
});
export type StaffSessionDto = z.infer<typeof staffSessionSchema>;

// ---------- Users — admin.user:read / :pii_reveal / :suspend ----------

export const adminUserSearchQuerySchema = cursorPaginationQuerySchema.extend({
  /** A user id, a full e-mail, a full phone number (exact match) or part of a name. */
  q: z.string().trim().min(2).max(120).optional(),
  status: userStatusSchema.optional(),
  staffOnly: queryBooleanSchema.optional(),
});
export type AdminUserSearchQuery = z.infer<typeof adminUserSearchQuerySchema>;

export const adminUserSummarySchema = z.object({
  id: uuidSchema,
  nameMasked: z.string().nullable(),
  emailMasked: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  status: userStatusSchema,
  platformRoles: z.array(platformRoleSchema),
  createdAt: isoDateTimeSchema,
  lastSeenAt: isoDateTimeSchema.nullable(),
});
export type AdminUserSummaryDto = z.infer<typeof adminUserSummarySchema>;

export const adminAuditEntrySchema = auditLogEntrySchema.extend({
  actorType: z.string(),
  /** Staff e-mail, "System", or a masked label for non-staff actors. */
  actorLabel: z.string(),
  reason: z.string().nullable(),
  requestId: z.string(),
});
export type AdminAuditEntryDto = z.infer<typeof adminAuditEntrySchema>;

export const platformRoleAssignmentSchema = z.object({
  id: uuidSchema,
  role: platformRoleSchema,
  grantedAt: isoDateTimeSchema,
  grantedById: uuidSchema,
  grantedByLabel: z.string(),
  reason: z.string().nullable(),
});
export type PlatformRoleAssignmentDto = z.infer<typeof platformRoleAssignmentSchema>;

export const adminUserDetailSchema = adminUserSummarySchema.extend({
  emailVerified: z.boolean(),
  phoneVerified: z.boolean(),
  signupMethod: z.string().nullable(),
  primaryIntent: z.enum(['BUYER', 'SELLER']).nullable(),
  suspendedAt: isoDateTimeSchema.nullable(),
  suspendedReason: z.string().nullable(),
  identities: z.array(z.object({ provider: z.string(), createdAt: isoDateTimeSchema, lastSignInAt: isoDateTimeSchema.nullable() })),
  memberships: z.array(
    z.object({
      membershipId: uuidSchema,
      organisationId: uuidSchema,
      organisationName: z.string(),
      role: organisationRoleSchema,
      status: z.string(),
    }),
  ),
  roleAssignments: z.array(platformRoleAssignmentSchema),
  counts: z.object({ preorders: z.number().int().nonnegative(), grievances: z.number().int().nonnegative() }),
  /** Newest-first decision trail for this user (suspensions, reveals, role changes, recovery). */
  history: z.array(adminAuditEntrySchema),
});
export type AdminUserDetailDto = z.infer<typeof adminUserDetailSchema>;

export const PII_FIELDS = ['name', 'email', 'phone'] as const;
export const piiFieldSchema = z.enum(PII_FIELDS);
export type PiiField = z.infer<typeof piiFieldSchema>;

/** `POST /v1/admin/users/:userId/pii-reveal` ⬆ (`admin.user:pii_reveal`): audited with the reason. */
export const revealUserPiiSchema = z
  .object({
    reason: staffReasonSchema,
    fields: z.array(piiFieldSchema).min(1).max(3).default(['name', 'email', 'phone']),
  })
  .strict();
export type RevealUserPiiInput = z.infer<typeof revealUserPiiSchema>;

export const revealedUserPiiSchema = z.object({
  userId: uuidSchema,
  name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  revealedAt: isoDateTimeSchema,
});
export type RevealedUserPiiDto = z.infer<typeof revealedUserPiiSchema>;

/** `POST /v1/admin/users/:userId/suspend` ⬆ (`admin.user:suspend`). Stored in `users.suspended_reason` (≤ 200). */
export const suspendUserSchema = z.object({ reason: z.string().trim().min(10).max(200) }).strict();
export type SuspendUserInput = z.infer<typeof suspendUserSchema>;

/** `POST /v1/admin/users/:userId/reactivate` ⬆ (`admin.user:suspend`). */
export const reactivateUserSchema = z.object({ reason: staffReasonSchema }).strict();
export type ReactivateUserInput = z.infer<typeof reactivateUserSchema>;

// ---------- Maker-checker approvals (SUPER_ADMIN grants, account recovery) ----------

export const staffApprovalKindSchema = z.enum(['PLATFORM_ROLE_GRANT', 'ACCOUNT_RECOVERY']);
export type StaffApprovalKind = z.infer<typeof staffApprovalKindSchema>;

export const staffApprovalStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED']);
export type StaffApprovalStatus = z.infer<typeof staffApprovalStatusSchema>;

/** Pending approvals lapse after this long (Plan 01 §4.1 recovery, §5.4 maker-checker). */
export const STAFF_APPROVAL_TTL_HOURS = 48;

export const recoveryContactTypeSchema = z.enum(['phone', 'email']);
export type RecoveryContactType = z.infer<typeof recoveryContactTypeSchema>;

/**
 * Ownership proof for a phone-lost account (Plan 01 §4.1): the requester confirms each item
 * against the buyer's records. All three must match.
 */
export const recoveryEvidenceSchema = z
  .object({
    preorderNumberMatched: z.literal(true),
    paymentUtrLast6Matched: z.literal(true),
    deliveryPincodeMatched: z.literal(true),
    /** Free-text notes without raw PII (ticket number, channel). */
    notes: z.string().trim().max(500).optional(),
  })
  .strict();
export type RecoveryEvidence = z.infer<typeof recoveryEvidenceSchema>;

/** What an ACCOUNT_RECOVERY request changes: a contact, or the MFA factors (lost authenticator, Plan 01 §7.1). */
export const recoveryTypeSchema = z.enum(['CONTACT_CHANGE', 'MFA_RESET']);
export type RecoveryType = z.infer<typeof recoveryTypeSchema>;

/** Identity check before a factor reset; staff targets need a SUPER_ADMIN requester and a second SUPER_ADMIN approver. */
export const mfaResetEvidenceSchema = z
  .object({
    identityConfirmed: z.literal(true),
    method: z.enum(['VIDEO_CALL', 'IN_PERSON', 'CALLBACK_REGISTERED_CONTACT']),
    /** Free-text notes without raw PII (ticket number, channel). */
    notes: z.string().trim().max(500).optional(),
  })
  .strict();
export type MfaResetEvidence = z.infer<typeof mfaResetEvidenceSchema>;

export const staffApprovalRequestSchema = z.object({
  id: uuidSchema,
  kind: staffApprovalKindSchema,
  status: staffApprovalStatusSchema,
  targetUserId: uuidSchema,
  targetLabel: z.string(),
  /** PLATFORM_ROLE_GRANT only. */
  role: platformRoleSchema.nullable(),
  /** ACCOUNT_RECOVERY only. */
  recoveryType: recoveryTypeSchema.nullable(),
  /** CONTACT_CHANGE only. The raw contact is never stored; the approver re-enters it. */
  contactType: recoveryContactTypeSchema.nullable(),
  newContactMasked: z.string().nullable(),
  evidence: z.union([recoveryEvidenceSchema, mfaResetEvidenceSchema]).nullable(),
  reason: z.string(),
  requestedById: uuidSchema,
  requestedByLabel: z.string(),
  requestedAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema,
  decidedById: uuidSchema.nullable(),
  decidedByLabel: z.string().nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  decisionReason: z.string().nullable(),
});
export type StaffApprovalRequestDto = z.infer<typeof staffApprovalRequestSchema>;

export const staffApprovalListQuerySchema = cursorPaginationQuerySchema.extend({
  kind: staffApprovalKindSchema.optional(),
  status: staffApprovalStatusSchema.optional(),
});
export type StaffApprovalListQuery = z.infer<typeof staffApprovalListQuerySchema>;

/** Approve or reject a pending request (the decider must differ from the requester). */
export const decideStaffApprovalSchema = z.object({ reason: staffReasonSchema }).strict();
export type DecideStaffApprovalInput = z.infer<typeof decideStaffApprovalSchema>;

// ---------- Staff management — admin.staff:manage ⬆ ----------

export const staffMemberSchema = z.object({
  userId: uuidSchema,
  email: z.string().nullable(),
  nameMasked: z.string().nullable(),
  status: userStatusSchema,
  /** False when the e-mail is outside STAFF_EMAIL_DOMAINS (roles then have no effect). */
  onStaffDomain: z.boolean(),
  roles: z.array(platformRoleAssignmentSchema),
  lastSeenAt: isoDateTimeSchema.nullable(),
});
export type StaffMemberDto = z.infer<typeof staffMemberSchema>;

/** `POST /v1/admin/staff/grants` ⬆. SUPER_ADMIN grants become a pending request for a second approver. */
export const grantPlatformRoleSchema = z
  .object({
    userId: uuidSchema.optional(),
    /** Staff Workspace e-mail of an existing user (alternative to userId). */
    email: emailSchema.optional(),
    role: platformRoleSchema,
    reason: z.string().trim().min(10).max(300),
  })
  .strict()
  .refine((value) => (value.userId === undefined) !== (value.email === undefined), {
    message: 'Give exactly one of userId or email',
    path: ['userId'],
  });
export type GrantPlatformRoleInput = z.infer<typeof grantPlatformRoleSchema>;

export const grantPlatformRoleResultSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('GRANTED'), assignment: platformRoleAssignmentSchema, userId: uuidSchema }),
  z.object({ outcome: z.literal('PENDING_APPROVAL'), request: staffApprovalRequestSchema }),
]);
export type GrantPlatformRoleResultDto = z.infer<typeof grantPlatformRoleResultSchema>;

/** `POST /v1/admin/staff/:userId/roles/:role/revoke` ⬆. */
export const revokePlatformRoleSchema = z.object({ reason: z.string().trim().min(10).max(300) }).strict();
export type RevokePlatformRoleInput = z.infer<typeof revokePlatformRoleSchema>;

// ---------- Support-assisted recovery — admin.user:recover ⬆ (maker-checker) ----------

/** `POST /v1/admin/users/:userId/recovery-requests` ⬆ (SUPPORT or SUPER_ADMIN requests). */
export const createRecoveryRequestSchema = z
  .object({
    contactType: recoveryContactTypeSchema,
    newContact: z.string().trim().min(5).max(320),
    evidence: recoveryEvidenceSchema,
    reason: staffReasonSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const parsed = value.contactType === 'phone' ? phoneE164Schema.safeParse(value.newContact) : emailSchema.safeParse(value.newContact);
    if (!parsed.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newContact'],
        message: value.contactType === 'phone' ? 'Enter the phone in E.164 form, e.g. +919876543210' : 'Enter a valid e-mail',
      });
    }
  });
export type CreateRecoveryRequestInput = z.infer<typeof createRecoveryRequestSchema>;

/**
 * `POST /v1/admin/recovery-requests/:requestId/approve` ⬆ (SUPER_ADMIN, ≠ requester). The approver
 * re-enters the new contact from the evidence; it must match what the requester submitted.
 */
/** `POST /admin/users/:userId/mfa-reset-requests` ⬆ (`admin.user:recover`; staff targets also `admin.staff:manage`). */
export const createMfaResetRequestSchema = z
  .object({ evidence: mfaResetEvidenceSchema, reason: staffReasonSchema })
  .strict();
export type CreateMfaResetRequestInput = z.infer<typeof createMfaResetRequestSchema>;

/** `confirmNewContact` is required for CONTACT_CHANGE requests and ignored for MFA_RESET. */
export const approveRecoveryRequestSchema = z
  .object({ confirmNewContact: z.string().trim().min(5).max(320).optional(), reason: staffReasonSchema })
  .strict();
export type ApproveRecoveryRequestInput = z.infer<typeof approveRecoveryRequestSchema>;

// ---------- Audit — admin.audit:read (full log), per-resource trail ----------

export const adminAuditLogQuerySchema = auditLogQuerySchema.extend({
  resourceType: z.string().max(64).optional(),
  resourceId: z.string().max(128).optional(),
});
export type AdminAuditLogQuery = z.infer<typeof adminAuditLogQuerySchema>;

/**
 * Resource types whose decision trail a decision screen may show (`audit_logs.resource_type`,
 * Prisma model names). Each maps to the platform permission that can act on that resource.
 */
export const AUDIT_TRAIL_RESOURCE_TYPES = [
  'User',
  'PlatformRoleAssignment',
  'StaffApprovalRequest',
  'ModerationCase',
  'Organisation',
  'SellerProfile',
  'KybDocument',
  'Product',
  'Batch',
  'BatchTermsVersion',
  'Preorder',
  'RiskSignal',
  'Refund',
  'Payout',
  'Grievance',
  'Chargeback',
] as const;
export const auditTrailResourceTypeSchema = z.enum(AUDIT_TRAIL_RESOURCE_TYPES);
export type AuditTrailResourceType = z.infer<typeof auditTrailResourceTypeSchema>;

/** `GET /v1/admin/audit-logs/trail?resourceType=&resourceId=`. */
export const auditTrailQuerySchema = z.object({
  resourceType: auditTrailResourceTypeSchema,
  resourceId: z.string().trim().min(1).max(128),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AuditTrailQuery = z.infer<typeof auditTrailQuerySchema>;
