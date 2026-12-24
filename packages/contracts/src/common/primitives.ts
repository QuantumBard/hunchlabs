import { z } from 'zod';

/** RFC 4122 UUID (all ids are UUIDs; users.id equals the Supabase auth user id). */
export const uuidSchema = z.string().uuid();

/** ISO-8601 instant in UTC (`2027-01-31T18:29:59.000Z`). Display in IST is a UI concern. */
export const isoDateTimeSchema = z.string().datetime({ offset: true });

/**
 * Header the web sends with every API call (`X-Device-Id`, from the `hl_did` cookie).
 * Random first-party id, never a fingerprint; stored only as a salted hash.
 */
export const deviceIdSchema = z.string().uuid();

/** Indian mobile number in E.164 (`+91` followed by 10 digits starting 6–9). */
export const indianMobileE164Schema = z
  .string()
  .regex(/^\+91[6-9]\d{9}$/, 'Must be an Indian mobile number in +91XXXXXXXXXX format');

/** Any E.164 number (stored contacts, support lines). Prefer {@link indianMobileE164Schema} for sign-in. */
export const phoneE164Schema = z.string().regex(/^\+[1-9]\d{6,14}$/, 'Must be an E.164 phone number');

/**
 * Normalises common Indian mobile spellings to E.164 (`9876543210`, `09876543210`,
 * `919876543210`, `+91 98765-43210`). Returns null for landlines and anything else.
 */
export function normaliseIndianMobile(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let national: string | null = null;
  if (/^\+91\d{10}$/.test(digits)) national = digits.slice(3);
  else if (/^91\d{10}$/.test(digits)) national = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) national = digits.slice(1);
  else if (/^\d{10}$/.test(digits)) national = digits;
  if (!national || !/^[6-9]\d{9}$/.test(national)) return null;
  return `+91${national}`;
}

/** Lower-cases and trims an email address (the canonical `email_normalized` form). */
export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

/** Trimmed, lower-cased (canonical `email_normalized` form), ≤ 320 chars. */
export const emailSchema = z.string().trim().toLowerCase().email().max(320);

/** Org/brand slug (Plan 02 §3.4): 3–64 chars, lowercase alphanumerics and inner hyphens. */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/, 'Slug must be 3–64 lowercase letters, digits or inner hyphens');
