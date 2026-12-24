import { z } from 'zod';

import { attributionSchema } from '../common/attribution.js';
import { emailSchema, isoDateTimeSchema, phoneE164Schema, uuidSchema } from '../common/primitives.js';
import { noticeVersionSchema } from './consents.js';
import {
  authenticatorAssuranceLevelSchema,
  organisationRoleSchema,
  platformRoleSchema,
  userIntentSchema,
  userStatusSchema,
} from './roles.js';

const displayNameSchema = z.string().trim().min(1).max(160);

/** Memberships listed on `/v1/me` (ACTIVE only). Permissions are the role defaults (Plan 01 §5.4). */
export const meMembershipSchema = z.object({
  membershipId: uuidSchema,
  organisationId: uuidSchema,
  organisationSlug: z.string(),
  organisationName: z.string(),
  role: organisationRoleSchema,
  permissions: z.array(z.string()),
});
export type MeMembershipDto = z.infer<typeof meMembershipSchema>;

export const meUserSchema = z.object({
  id: uuidSchema,
  name: z.string().nullable(),
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  phone: z.string().nullable(),
  phoneVerified: z.boolean(),
  locale: z.string(),
  status: userStatusSchema,
  primaryIntent: userIntentSchema.nullable(),
  ageConfirmed: z.boolean(),
  sellerAccessGranted: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type MeUserDto = z.infer<typeof meUserSchema>;

/**
 * `GET /v1/me`. Works before provisioning: `provisioned = false`, `user = null` and the client
 * routes to the consent step (Plan 01 §5.1).
 */
export const meSchema = z.object({
  provisioned: z.boolean(),
  /** True when a required consent (Terms, Privacy notice) is missing or on an old version. */
  needsConsent: z.boolean(),
  /** Identity as asserted by the access token (Supabase Auth). */
  auth: z.object({
    userId: uuidSchema,
    email: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  user: meUserSchema.nullable(),
  session: z.object({
    sessionId: z.string().nullable(),
    aal: authenticatorAssuranceLevelSchema,
    mfaVerified: z.boolean(),
    mfaEnrolled: z.boolean(),
  }),
  memberships: z.array(meMembershipSchema),
  platform: z.object({
    roles: z.array(platformRoleSchema),
    permissions: z.array(z.string()),
  }),
  requiredConsents: z.array(
    z.object({
      purpose: z.enum(['terms_of_service', 'privacy_notice']),
      currentVersion: z.string(),
      acceptedVersion: z.string().nullable(),
    }),
  ),
});
export type MeDto = z.infer<typeof meSchema>;

/**
 * `POST /v1/me/bootstrap` — JIT provisioning (Plan 01 K-7, §11.3). Creates the `users` row,
 * the Terms + Privacy consents and the 18+ declaration atomically. Idempotent.
 */
export const bootstrapMeSchema = z
  .object({
    termsVersion: noticeVersionSchema,
    privacyVersion: noticeVersionSchema,
    /** Self-declared 18+ (K-15). Must be ticked by the user (never pre-ticked). */
    ageConfirmed: z.literal(true),
    name: displayNameSchema.optional(),
    primaryIntent: userIntentSchema.optional(),
    locale: z.enum(['en-IN', 'hi-IN']).optional(),
    /** `hl_aid` first-party anonymous id. */
    anonymousId: uuidSchema.optional(),
    attribution: attributionSchema.optional(),
    surface: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9_.-]+$/)
      .default('signup_form'),
    /** Optional, separate, unticked marketing opt-ins (G6). */
    marketing: z
      .object({
        email: z.boolean().optional(),
        whatsapp: z.boolean().optional(),
        sms: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type BootstrapMeInput = z.infer<typeof bootstrapMeSchema>;

/** `PATCH /v1/me`. Contact changes go through Supabase (§4.2), not here. */
export const updateMeSchema = z
  .object({
    name: displayNameSchema.optional(),
    primaryIntent: userIntentSchema.optional(),
    locale: z.enum(['en-IN', 'hi-IN']).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

/** `GET/PUT /v1/me/buyer-profile` (replaces the research panel profile). */
export const buyerProfileSchema = z.object({
  city: z.string().nullable(),
  stateCode: z.string().nullable(),
  interests: z.array(uuidSchema),
  updatedAt: isoDateTimeSchema.nullable(),
});
export type BuyerProfileDto = z.infer<typeof buyerProfileSchema>;

export const updateBuyerProfileSchema = z
  .object({
    city: z.string().trim().min(1).max(80).nullable().optional(),
    stateCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    interests: z.array(uuidSchema).max(20).optional(),
  })
  .strict();
export type UpdateBuyerProfileInput = z.infer<typeof updateBuyerProfileSchema>;

/** Public preview of a user for staff/admin surfaces (masked). */
export const userSummarySchema = z.object({
  id: uuidSchema,
  name: z.string().nullable(),
  emailMasked: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  status: userStatusSchema,
  createdAt: isoDateTimeSchema,
});
export type UserSummary = z.infer<typeof userSummarySchema>;

/** Contact fields accepted from Supabase claims (validated before they reach `users`). */
export const authContactSchema = z.object({
  email: emailSchema.nullable(),
  phone: phoneE164Schema.nullable(),
});
export type AuthContact = z.infer<typeof authContactSchema>;
