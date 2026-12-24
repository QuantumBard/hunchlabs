import { z } from 'zod';

export const fieldErrorSchema = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
});

/**
 * Stable machine-readable error codes. Clients switch on `error.code`, never on
 * the message. Identity codes come from Plan 01 §15.1; commerce codes from
 * Plan 02 §5, §11.
 */
export const API_ERROR_CODES = [
  // Generic
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'IDEMPOTENCY_KEY_REUSED',
  'IDEMPOTENCY_KEY_REQUIRED',
  'SEMANTIC_VALIDATION_ERROR',
  'INVALID_STATE_TRANSITION',
  'RATE_LIMITED',
  'UPSTREAM_ERROR',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
  // Identity / authorization (Plan 01 §15.1)
  'AUTH_REQUIRED',
  'SESSION_REVOKED',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_NOT_PROVISIONED',
  'CONSENT_REQUIRED',
  'CONSENT_VERSION_MISMATCH',
  'PERMISSION_DENIED',
  'STAFF_ONLY',
  'MFA_REQUIRED',
  'MFA_ENROLMENT_REQUIRED',
  'STEP_UP_REQUIRED',
  'REAUTH_REQUIRED',
  'PHONE_VERIFICATION_REQUIRED',
  'EMAIL_VERIFICATION_REQUIRED',
  'CAPTCHA_FAILED',
  'INVITE_EMAIL_MISMATCH',
  'INVITE_EXPIRED',
  'CONTACT_ALREADY_LINKED',
  'SELLER_ACCESS_REQUIRED',
  // Commerce (Plan 02)
  'BATCH_NOT_LIVE',
  'BATCH_CLOSED',
  'SOLD_OUT',
  'PER_BUYER_LIMIT_EXCEEDED',
  'TOTAL_MISMATCH',
  'TERMS_VERSION_MISMATCH',
  'NOT_DELIVERABLE',
  'SELLER_MEMBER_PURCHASE',
  'SELLER_NOT_VERIFIED',
  'SELLER_CAP_EXCEEDED',
  'PAYOUT_BLOCKED',
  'MAKER_CHECKER_VIOLATION',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    fieldErrors: z.array(fieldErrorSchema).optional(),
    details: z.record(z.unknown()).nullable().optional(),
  }),
  requestId: z.string(),
});

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

/** `details` of a 401 `STEP_UP_REQUIRED` (Plan 01 §7.2). */
export const stepUpRequiredDetailsSchema = z.object({
  requiredAal: z.literal('aal2'),
  maxAgeSec: z.number().int().positive(),
});
export type StepUpRequiredDetails = z.infer<typeof stepUpRequiredDetailsSchema>;
