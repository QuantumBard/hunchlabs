import { z } from 'zod';

import { isoDateTimeSchema } from '../common/primitives.js';

/**
 * Consent purposes (Plan 01 §8.2, Plan 03 G6). Each grant and withdrawal is a separate,
 * append-only `consent_records` row; the current state is the latest row per
 * subject × purpose × channel.
 */
export const CONSENT_PURPOSES = [
  'terms_of_service',
  'privacy_notice',
  'hunchlabs_marketing',
  'share_with_seller',
  'whatsapp_updates',
  'review_publish',
  'reservation_terms',
] as const;
export const consentPurposeSchema = z.enum(CONSENT_PURPOSES);
export type ConsentPurpose = z.infer<typeof consentPurposeSchema>;

/** Accepted at sign-up (with the 18+ declaration); cannot be withdrawn except by deleting the account. */
export const REQUIRED_SIGNUP_CONSENTS = ['terms_of_service', 'privacy_notice'] as const satisfies readonly ConsentPurpose[];
export type RequiredSignupConsent = (typeof REQUIRED_SIGNUP_CONSENTS)[number];

export const consentChannelSchema = z.enum(['email', 'whatsapp', 'sms', 'web']);
export type ConsentChannel = z.infer<typeof consentChannelSchema>;

export const consentActionSchema = z.enum(['GRANTED', 'WITHDRAWN']);
export type ConsentAction = z.infer<typeof consentActionSchema>;

export const consentSubjectTypeSchema = z.enum(['USER', 'WAITLIST_ENTRY', 'INTEREST']);
export type ConsentSubjectType = z.infer<typeof consentSubjectTypeSchema>;

/** Where the consent was captured (`signup_form`, `checkout`, `account_privacy`, …). */
export const consentSurfaceSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9_.-]+$/, 'Surface must be a lower-case token');

export const noticeVersionSchema = z.string().trim().min(1).max(64);

/** `POST /v1/me/consents` */
export const recordConsentSchema = z
  .object({
    purpose: consentPurposeSchema,
    channel: consentChannelSchema.optional(),
    action: consentActionSchema,
    noticeVersion: noticeVersionSchema,
    surface: consentSurfaceSchema.default('account_privacy'),
  })
  .strict();
export type RecordConsentInput = z.infer<typeof recordConsentSchema>;

/** Current state for one purpose × channel. */
export const consentStateSchema = z.object({
  purpose: consentPurposeSchema,
  channel: consentChannelSchema.nullable(),
  granted: z.boolean(),
  noticeVersion: z.string(),
  surface: z.string(),
  updatedAt: isoDateTimeSchema,
});
export type ConsentStateDto = z.infer<typeof consentStateSchema>;

/** `GET /v1/me/consents` */
export const consentListSchema = z.object({
  consents: z.array(consentStateSchema),
  /** Versions the platform currently requires for the sign-up consents. */
  currentVersions: z.object({
    termsOfService: z.string(),
    privacyNotice: z.string(),
  }),
});
export type ConsentListDto = z.infer<typeof consentListSchema>;
