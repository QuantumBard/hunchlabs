import { z } from 'zod';

import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import {
  authenticatorAssuranceLevelSchema,
  dataRequestStatusSchema,
  dataRequestTypeSchema,
} from './roles.js';

/**
 * `/account/*` read models and data-principal requests (Plan 01 §4.4, §8.2, §8.3, §15.3).
 * Credentials, MFA factors and identity linking go to Supabase Auth directly from the browser;
 * the API only exposes what it can read and records requests it must act on.
 */

/** One Supabase Auth session as listed on `/account/security`. IPs are coarse (last octet hidden). */
export const authSessionSchema = z.object({
  sessionId: z.string(),
  current: z.boolean(),
  createdAt: isoDateTimeSchema.nullable(),
  refreshedAt: isoDateTimeSchema.nullable(),
  notAfter: isoDateTimeSchema.nullable(),
  userAgent: z.string().nullable(),
  ipCoarse: z.string().nullable(),
  aal: authenticatorAssuranceLevelSchema.nullable(),
});
export type AuthSessionDto = z.infer<typeof authSessionSchema>;

/** `GET /v1/me/sessions`. Per-session revoke is not offered (Plan 01 §4.4): sign out others/everywhere instead. */
export const authSessionListSchema = z.object({
  sessions: z.array(authSessionSchema),
  /** False when only the current session can be read (local stack or no `auth.sessions` reader). */
  complete: z.boolean(),
});
export type AuthSessionListDto = z.infer<typeof authSessionListSchema>;

/** Sign-in methods linked to the account (`auth.identities`). */
export const authIdentitySchema = z.object({
  provider: z.string(),
  createdAt: isoDateTimeSchema.nullable(),
  lastSignInAt: isoDateTimeSchema.nullable(),
});
export type AuthIdentityDto = z.infer<typeof authIdentitySchema>;

/** `GET /v1/me/identities`. Unlinking needs at least two identities (Plan 01 §4.3). */
export const authIdentityListSchema = z.object({
  identities: z.array(authIdentitySchema),
  canUnlink: z.boolean(),
});
export type AuthIdentityListDto = z.infer<typeof authIdentityListSchema>;

/** Why an erasure request cannot complete yet (from the `ErasureBlockerRegistry`). */
export const erasureBlockerSchema = z.object({
  code: z.string(),
  message: z.string(),
  source: z.string(),
  until: isoDateTimeSchema.nullable(),
});
export type ErasureBlockerDto = z.infer<typeof erasureBlockerSchema>;

export const dataPrincipalRequestSchema = z.object({
  id: uuidSchema,
  type: dataRequestTypeSchema,
  status: dataRequestStatusSchema,
  receivedAt: isoDateTimeSchema,
  /** Statutory response date (received + 90 days). */
  dueBy: isoDateTimeSchema,
  resolvedAt: isoDateTimeSchema.nullable(),
  blockers: z.array(erasureBlockerSchema),
});
export type DataPrincipalRequestDto = z.infer<typeof dataPrincipalRequestSchema>;

/** `GET /v1/me/data-requests` */
export const dataPrincipalRequestListSchema = z.object({
  requests: z.array(dataPrincipalRequestSchema),
});
export type DataPrincipalRequestListDto = z.infer<typeof dataPrincipalRequestListSchema>;

/** `POST /v1/me/data-export`: async export, emailed link valid 24 h (Plan 01 §8.2). Idempotent while one is open. */
export const requestDataExportSchema = z.object({}).strict();
export type RequestDataExportInput = z.infer<typeof requestDataExportSchema>;

/** `POST /v1/me/deletion-request` (recent sign-in required). */
export const requestAccountDeletionSchema = z
  .object({
    /** The user typed/ticked an explicit confirmation. */
    confirm: z.literal(true),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type RequestAccountDeletionInput = z.infer<typeof requestAccountDeletionSchema>;

/** Response of `POST|GET /v1/me/deletion-request` and `DELETE` (cancel). */
export const accountDeletionStatusSchema = z.object({
  request: dataPrincipalRequestSchema.nullable(),
  /** True while blockers (open pre-orders, refunds, payouts…) prevent scheduling. */
  blocked: z.boolean(),
  /** End of the 14-day cancel window once scheduled. */
  scheduledFor: isoDateTimeSchema.nullable(),
});
export type AccountDeletionStatusDto = z.infer<typeof accountDeletionStatusSchema>;

/**
 * `POST /v1/me/contact-change-intent`: checked before the browser calls Supabase `updateUser`
 * (recent sign-in required; phone limited to 2 changes per 30 days, Plan 01 §4.2).
 */
export const contactChangeIntentSchema = z.object({ field: z.enum(['email', 'phone']) }).strict();
export type ContactChangeIntentInput = z.infer<typeof contactChangeIntentSchema>;

export const contactChangeAllowanceSchema = z.object({
  field: z.enum(['email', 'phone']),
  allowed: z.boolean(),
  changesLast30d: z.number().int().nonnegative(),
  /** Null when the field has no rolling limit. */
  limit: z.number().int().positive().nullable(),
  /** When the next change becomes possible if `allowed` is false. */
  retryAfter: isoDateTimeSchema.nullable(),
});
export type ContactChangeAllowanceDto = z.infer<typeof contactChangeAllowanceSchema>;
