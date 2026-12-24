import { z } from 'zod';

import { attributionTouchSchema } from '../common/attribution.js';
import { uuidSchema } from '../common/primitives.js';
import { consentActionSchema, consentChannelSchema, consentPurposeSchema, consentSubjectTypeSchema } from '../identity/consents.js';
import { referralProgrammeSchema, waitlistRoleSchema } from '../identity/growth.js';
import { organisationRoleSchema, signupMethodSchema, userIntentSchema } from '../identity/roles.js';

/**
 * Identity outbox events (Plan 01 §15.4). Ids only, never PII; every payload is strict so a
 * stray contact field fails validation at emit time.
 */
export const IDENTITY_EVENT_TYPES = [
  'user.registered',
  'user.contact_changed',
  'user.profile_completed',
  'user.intent_set',
  'user.suspended',
  'user.reactivated',
  'user.deletion_requested',
  'user.deletion_cancelled',
  'user.erased',
  'user.mfa_enrolled',
  'user.mfa_removed',
  'consent.granted',
  'consent.withdrawn',
  'invitation.created',
  'invitation.accepted',
  'invitation.revoked',
  'invitation.expired',
  'invitation.resent',
  'membership.created',
  'membership.role_changed',
  'membership.removed',
  'organisation.ownership_transferred',
  'waitlist.joined',
  'waitlist.invited',
  'invite_code.redeemed',
  'referral.attributed',
] as const;
export const identityEventTypeSchema = z.enum(IDENTITY_EVENT_TYPES);
export type IdentityEventType = z.infer<typeof identityEventTypeSchema>;

const userOnly = z.object({ userId: uuidSchema }).strict();
const byStaff = z.object({ userId: uuidSchema, byStaffId: uuidSchema.nullable() }).strict();
const consentPayload = z
  .object({
    subjectType: consentSubjectTypeSchema,
    subjectId: uuidSchema,
    purpose: consentPurposeSchema,
    channel: consentChannelSchema.nullable(),
    action: consentActionSchema,
    noticeVersion: z.string(),
    surface: z.string(),
  })
  .strict();
const invitationPayload = z
  .object({ invitationId: uuidSchema, organisationId: uuidSchema, role: organisationRoleSchema })
  .strict();
const membershipPayload = z
  .object({
    membershipId: uuidSchema,
    organisationId: uuidSchema,
    userId: uuidSchema,
    role: organisationRoleSchema,
    previousRole: organisationRoleSchema.optional(),
  })
  .strict();

export const IDENTITY_EVENT_PAYLOAD_SCHEMAS = {
  'user.registered': z
    .object({
      userId: uuidSchema,
      signupMethod: signupMethodSchema.nullable(),
      primaryIntent: userIntentSchema.nullable(),
      anonymousId: uuidSchema.nullable(),
      firstTouch: attributionTouchSchema.nullable(),
      lastTouch: attributionTouchSchema.nullable(),
      inviteCodeUsed: z.string().nullable(),
      referralCode: z.string().nullable(),
    })
    .strict(),
  'user.contact_changed': z
    .object({ userId: uuidSchema, field: z.enum(['email', 'phone']), verified: z.boolean() })
    .strict(),
  'user.profile_completed': z.object({ userId: uuidSchema, kind: z.enum(['buyer_profile']) }).strict(),
  'user.intent_set': z.object({ userId: uuidSchema, primaryIntent: userIntentSchema }).strict(),
  'user.suspended': byStaff,
  'user.reactivated': byStaff,
  'user.deletion_requested': userOnly,
  'user.deletion_cancelled': userOnly,
  'user.erased': userOnly,
  'user.mfa_enrolled': userOnly,
  'user.mfa_removed': userOnly,
  'consent.granted': consentPayload,
  'consent.withdrawn': consentPayload,
  'invitation.created': invitationPayload,
  'invitation.accepted': invitationPayload,
  'invitation.revoked': invitationPayload,
  'invitation.expired': invitationPayload,
  'invitation.resent': invitationPayload,
  'membership.created': membershipPayload,
  'membership.role_changed': membershipPayload,
  'membership.removed': membershipPayload,
  'organisation.ownership_transferred': z
    .object({ organisationId: uuidSchema, fromUserId: uuidSchema, toUserId: uuidSchema })
    .strict(),
  'waitlist.joined': z.object({ waitlistEntryId: uuidSchema, role: waitlistRoleSchema }).strict(),
  'waitlist.invited': z
    .object({ waitlistEntryId: uuidSchema, role: waitlistRoleSchema, inviteCodeId: uuidSchema })
    .strict(),
  'invite_code.redeemed': z
    .object({ inviteCodeId: uuidSchema, userId: uuidSchema, role: waitlistRoleSchema })
    .strict(),
  'referral.attributed': z
    .object({
      referralAttributionId: uuidSchema,
      referralCodeId: uuidSchema,
      refereeUserId: uuidSchema,
      programme: referralProgrammeSchema,
    })
    .strict(),
} as const satisfies Record<IdentityEventType, z.ZodTypeAny>;

export type IdentityEventPayloadSchemas = typeof IDENTITY_EVENT_PAYLOAD_SCHEMAS;
export type IdentityEventPayload<T extends IdentityEventType> = z.infer<IdentityEventPayloadSchemas[T]>;

/** Aggregate each identity event is recorded against (`outbox_events.aggregate_type`). */
export const IDENTITY_EVENT_AGGREGATE: Readonly<Record<IdentityEventType, string>> = {
  'user.registered': 'User',
  'user.contact_changed': 'User',
  'user.profile_completed': 'User',
  'user.intent_set': 'User',
  'user.suspended': 'User',
  'user.reactivated': 'User',
  'user.deletion_requested': 'User',
  'user.deletion_cancelled': 'User',
  'user.erased': 'User',
  'user.mfa_enrolled': 'User',
  'user.mfa_removed': 'User',
  'consent.granted': 'ConsentRecord',
  'consent.withdrawn': 'ConsentRecord',
  'invitation.created': 'Invitation',
  'invitation.accepted': 'Invitation',
  'invitation.revoked': 'Invitation',
  'invitation.expired': 'Invitation',
  'invitation.resent': 'Invitation',
  'membership.created': 'Membership',
  'membership.role_changed': 'Membership',
  'membership.removed': 'Membership',
  'organisation.ownership_transferred': 'Organisation',
  'waitlist.joined': 'WaitlistEntry',
  'waitlist.invited': 'WaitlistEntry',
  'invite_code.redeemed': 'InviteCode',
  'referral.attributed': 'ReferralAttribution',
};
