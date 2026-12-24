import { z } from 'zod';

import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import {
  audienceSizeBucketSchema,
  referralProgrammeSchema,
  waitlistRoleSchema,
  waitlistStatusSchema,
} from '../identity/growth.js';

/**
 * Growth API DTOs (Plan 03 §7.3, G1, G2, G9). Request bodies for joining the waitlist and
 * redeeming an invite live in `identity/growth.ts`; this file adds the responses and the staff
 * endpoints. Ids and buckets only in events; contacts are always masked on staff surfaces.
 */

/**
 * Category hints on the waitlist forms: the launch categories (joint decision D8, Plan 02 D-9).
 * Buyers may send several, comma-separated, in `categoryHint`.
 */
export const WAITLIST_CATEGORY_HINTS = ['packaged-food', 'fashion-apparel', 'home-lifestyle', 'personal-care', 'other'] as const;
export const waitlistCategoryHintSchema = z.enum(WAITLIST_CATEGORY_HINTS);
export type WaitlistCategoryHint = z.infer<typeof waitlistCategoryHintSchema>;

/** `POST /v1/waitlist` response. Same shape for a new and a repeated sign-up. */
export const waitlistJoinResultSchema = z.object({
  role: waitlistRoleSchema,
  status: waitlistStatusSchema,
  /**
   * Live rank among waiting sellers (1 = next invite), computed at request time from real
   * entries. `null` for buyers (alerts are not ranked) and once invited.
   */
  position: z.number().int().positive().nullable(),
  /** Real number of sellers waiting right now; `null` for buyers. */
  waitingCount: z.number().int().nonnegative().nullable(),
  /**
   * Seller share code. When another maker joins with it, the owner moves up: an earlier
   * onboarding slot only, never a fee credit or cash (Plan 03 §7.3). `null` for buyers.
   */
  referralCode: z.string().nullable(),
  /** Path to share, e.g. `/waitlist?ref=W…`. */
  referralPath: z.string().nullable(),
  asOf: isoDateTimeSchema,
});
export type WaitlistJoinResultDto = z.infer<typeof waitlistJoinResultSchema>;

/** Cohort labels, e.g. `pilot-2027-01-w2`. */
export const cohortSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/, 'Cohort: 3–64 lowercase letters, digits or hyphens');

/** `POST /v1/invite-codes/redeem` response. */
export const redeemInviteCodeResultSchema = z.object({
  role: waitlistRoleSchema,
  cohort: z.string().nullable(),
  /** Seller onboarding unlocked (`users.seller_access_granted_at`), Plan 01 X-1. */
  sellerAccessGranted: z.boolean(),
  /** The user had already redeemed it (no use consumed). */
  alreadyRedeemed: z.boolean(),
});
export type RedeemInviteCodeResultDto = z.infer<typeof redeemInviteCodeResultSchema>;

/** Referral code values (user/organisation codes and waitlist share codes). */
export const referralCodeValueSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6,32}$/, 'Invalid referral code');

/** `GET /v1/referrals/code?programme=`: the signed-in user's own code (buyers refer buyers). */
export const referralCodeQuerySchema = z.object({ programme: z.enum(['buyer_to_buyer']).default('buyer_to_buyer') }).strict();
export type ReferralCodeQuery = z.infer<typeof referralCodeQuerySchema>;

/** `POST /v1/referrals/attribute`: record who referred the signed-in user (no reward here). */
export const attributeReferralSchema = z.object({ code: referralCodeValueSchema }).strict();
export type AttributeReferralInput = z.infer<typeof attributeReferralSchema>;

export const referralAttributionOutcomeSchema = z.enum([
  'ATTRIBUTED',
  'ALREADY_ATTRIBUTED',
  'SELF_REFERRAL',
  'CODE_NOT_FOUND',
  'WINDOW_CLOSED',
]);
export type ReferralAttributionOutcome = z.infer<typeof referralAttributionOutcomeSchema>;

export const referralAttributionResultSchema = z.object({
  attributed: z.boolean(),
  outcome: referralAttributionOutcomeSchema,
  programme: referralProgrammeSchema.nullable(),
});
export type ReferralAttributionResultDto = z.infer<typeof referralAttributionResultSchema>;

// ---------------------------------------------------------------------------------------------
// Staff endpoints (`admin.seller:manage`)
// ---------------------------------------------------------------------------------------------

/** `GET /v1/admin/waitlist` */
export const adminWaitlistQuerySchema = z
  .object({
    role: waitlistRoleSchema.default('SELLER'),
    status: waitlistStatusSchema.default('WAITING'),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();
export type AdminWaitlistQuery = z.infer<typeof adminWaitlistQuerySchema>;

export const adminWaitlistEntrySchema = z.object({
  id: uuidSchema,
  role: waitlistRoleSchema,
  status: waitlistStatusSchema,
  position: z.number().int().positive().nullable(),
  score: z.number().int().nullable(),
  brand: z.string().nullable(),
  categoryHint: z.string().nullable(),
  city: z.string().nullable(),
  audienceSizeBucket: audienceSizeBucketSchema.nullable(),
  plannedMonth: z.string().nullable(),
  instagramHandle: z.string().nullable(),
  source: z.string().nullable(),
  referredCount: z.number().int().nonnegative(),
  emailMasked: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  marketingConsent: z.object({ email: z.boolean(), whatsapp: z.boolean() }),
  inviteCodeId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type AdminWaitlistEntryDto = z.infer<typeof adminWaitlistEntrySchema>;

/** `POST /v1/admin/waitlist/invitations`: invite the top `limit` waiting entries by score. */
export const adminInviteWaitlistCohortSchema = z
  .object({
    role: waitlistRoleSchema.default('SELLER'),
    cohort: cohortSchema,
    limit: z.number().int().min(1).max(100),
    expiresInDays: z.number().int().min(1).max(90).default(14),
  })
  .strict();
export type AdminInviteWaitlistCohortInput = z.infer<typeof adminInviteWaitlistCohortSchema>;

export const waitlistCohortInviteResultSchema = z.object({
  cohort: z.string(),
  invited: z.array(z.object({ waitlistEntryId: uuidSchema, inviteCodeId: uuidSchema, code: z.string() })),
});
export type WaitlistCohortInviteResultDto = z.infer<typeof waitlistCohortInviteResultSchema>;

/** `POST /v1/admin/invite-codes`: free-standing codes (incubator cohorts, partners). */
export const adminCreateInviteCodesSchema = z
  .object({
    role: waitlistRoleSchema,
    cohort: cohortSchema,
    count: z.number().int().min(1).max(200),
    maxUses: z.number().int().min(1).max(1000).default(1),
    expiresInDays: z.number().int().min(1).max(90).default(14),
  })
  .strict();
export type AdminCreateInviteCodesInput = z.infer<typeof adminCreateInviteCodesSchema>;

export const inviteCodeDtoSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  role: waitlistRoleSchema,
  cohort: z.string().nullable(),
  maxUses: z.number().int().positive(),
  uses: z.number().int().nonnegative(),
  expiresAt: isoDateTimeSchema.nullable(),
  disabledAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type InviteCodeDto = z.infer<typeof inviteCodeDtoSchema>;

/** `GET /v1/admin/invite-codes?cohort=` */
export const adminInviteCodeListQuerySchema = z
  .object({ cohort: cohortSchema.optional(), limit: z.coerce.number().int().min(1).max(500).default(100) })
  .strict();
export type AdminInviteCodeListQuery = z.infer<typeof adminInviteCodeListQuerySchema>;
