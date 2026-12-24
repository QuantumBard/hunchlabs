import { z } from 'zod';

import { attributionSchema } from '../common/attribution.js';
import { emailSchema, indianMobileE164Schema, uuidSchema } from '../common/primitives.js';

/** Growth records owned by identity (Plan 01 §11.2 at Plan 03's request: G1, G2, G9). */
export const waitlistRoleSchema = z.enum(['BUYER', 'SELLER']);
export type WaitlistRole = z.infer<typeof waitlistRoleSchema>;

export const waitlistStatusSchema = z.enum(['WAITING', 'INVITED', 'CONVERTED', 'REMOVED']);
export type WaitlistStatus = z.infer<typeof waitlistStatusSchema>;

export const audienceSizeBucketSchema = z.enum(['lt_1k', '1k-10k', '10k-50k', '50k-250k', 'gt_250k']);

/** `POST /v1/waitlist` (public, Turnstile + throttle, §15.7). */
export const joinWaitlistSchema = z
  .object({
    role: waitlistRoleSchema,
    email: emailSchema.optional(),
    phone: indianMobileE164Schema.optional(),
    name: z.string().trim().min(1).max(160).optional(),
    brand: z.string().trim().min(1).max(160).optional(),
    categoryHint: z.string().trim().min(1).max(80).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    audienceSizeBucket: audienceSizeBucketSchema.optional(),
    plannedMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
    referrerCode: z.string().trim().min(4).max(32).optional(),
    anonymousId: uuidSchema.optional(),
    attribution: attributionSchema.optional(),
    /** Explicit, unticked marketing consent for the given contact. */
    marketingConsent: z.boolean().default(false),
    /**
     * Per-channel marketing opt-ins (Plan 03 §7.3, §10.4), each a separate unticked box. When
     * present it replaces `marketingConsent`; a channel needs its contact (email / WhatsApp number).
     */
    consentChannels: z
      .object({ email: z.boolean().optional(), whatsapp: z.boolean().optional() })
      .strict()
      .optional(),
    /** Public Instagram handle (sellers, optional); a leading "@" is dropped. */
    instagramHandle: z
      .string()
      .trim()
      .transform((value) => value.replace(/^@/, ''))
      .pipe(z.string().regex(/^[A-Za-z0-9._]{1,30}$/, 'Instagram handles use letters, numbers, "." and "_" (max 30)'))
      .optional(),
    noticeVersion: z.string().min(1).max(64),
    turnstileToken: z.string().min(1).max(4096),
    /** Honeypot: must be empty. */
    website: z.string().max(0).optional(),
  })
  .strict()
  .refine((value) => value.email !== undefined || value.phone !== undefined, 'Email or phone is required')
  .refine((value) => !value.consentChannels?.email || value.email !== undefined, {
    message: 'Email updates need an email address',
    path: ['consentChannels', 'email'],
  })
  .refine((value) => !value.consentChannels?.whatsapp || value.phone !== undefined, {
    message: 'WhatsApp updates need a WhatsApp number',
    path: ['consentChannels', 'whatsapp'],
  });
export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;

/** `POST /v1/invite-codes/redeem` — codes ≥ 8 chars from a 32-char alphabet. */
export const inviteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{8,32}$/, 'Invalid invite code');
export const redeemInviteCodeSchema = z.object({ code: inviteCodeSchema }).strict();
export type RedeemInviteCodeInput = z.infer<typeof redeemInviteCodeSchema>;

export const referralProgrammeSchema = z.enum(['seller_to_seller', 'buyer_to_buyer', 'creator']);
export type ReferralProgramme = z.infer<typeof referralProgrammeSchema>;

export const referralCodeSchema = z.object({
  code: z.string(),
  programme: referralProgrammeSchema,
  shareUrl: z.string().url(),
});
export type ReferralCodeDto = z.infer<typeof referralCodeSchema>;
