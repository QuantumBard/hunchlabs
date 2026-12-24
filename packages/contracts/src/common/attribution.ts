import { z } from 'zod';

/**
 * Attribution allow-list (Plan 03 G2 / §9.2, Plan 01 §15.2, Plan 02 §14.3-5).
 * Sent by the web in request bodies (the API is cookie-less), ≤ 1 KB, no PII.
 * Unknown keys are rejected (`.strict()`).
 */
export const attributionRefTypeSchema = z.enum([
  'seller_share',
  'buyer_share',
  'discovery',
  'digest',
  'search',
  'ad',
  'partner',
  'embed',
  'direct',
  'unknown',
]);

export const attributionChannelSchema = z.enum([
  'whatsapp',
  'instagram',
  'qr',
  'email',
  'linkedin',
  'other',
]);

export type AttributionRefType = z.infer<typeof attributionRefTypeSchema>;
export type AttributionChannel = z.infer<typeof attributionChannelSchema>;

const shortToken = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9._~\-]+$/, 'Only URL-safe tokens are allowed');

export const attributionTouchSchema = z
  .object({
    utmSource: shortToken.optional(),
    utmMedium: shortToken.optional(),
    utmCampaign: shortToken.optional(),
    refType: attributionRefTypeSchema.optional(),
    channel: attributionChannelSchema.optional(),
    /** Batch share code (`/b/:publicCode`). */
    shareCode: shortToken.optional(),
    referralCode: shortToken.optional(),
    /** Landing path only (no query string, no host). */
    landingPath: z
      .string()
      .max(200)
      .regex(/^\/[^?#\s]*$/, 'Path only, no query string')
      .optional(),
    seenAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export type AttributionTouch = z.infer<typeof attributionTouchSchema>;

export const ATTRIBUTION_MAX_BYTES = 1024;

/** UTF-8 byte length without relying on DOM/Node globals (contracts also runs in the browser). */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const attributionSchema = z
  .object({
    firstTouch: attributionTouchSchema.optional(),
    lastTouch: attributionTouchSchema.optional(),
    /** Self-reported "how did you hear about us" bucket. */
    selfReportedSource: shortToken.optional(),
  })
  .strict()
  .refine(
    (value) => utf8ByteLength(JSON.stringify(value)) <= ATTRIBUTION_MAX_BYTES,
    `Attribution must be at most ${ATTRIBUTION_MAX_BYTES} bytes`,
  );

export type Attribution = z.infer<typeof attributionSchema>;
