import { z } from 'zod';

/**
 * India-specific identifiers and reference codes (Plan 02 §3, §7.3, §12.3).
 * Validators check format (and the GSTIN checksum) only; existence is checked
 * by the KYC provider (`KycProviderPort`).
 */

/** India Post PIN code: 6 digits, first digit 1–9. */
export const pincodeSchema = z.string().regex(/^[1-9][0-9]{5}$/, 'Must be a 6-digit Indian PIN code');

/** PAN: AAAAA9999A. The 4th character is the holder type (P, F, C, H, T, A, …). */
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const panSchema = z.string().regex(PAN_REGEX, 'Must be a 10-character PAN (AAAAA9999A)');

/**
 * PAN holder type from the 4th character (Plan 02 §3.2): P individual/proprietor,
 * F firm/LLP, C company, H HUF, A AOP, T trust, B BOI, L local authority,
 * J artificial juridical person, G government. Returns null for malformed input.
 */
export function panHolderType(pan: string): string | null {
  if (!PAN_REGEX.test(pan)) return null;
  return pan.charAt(3);
}

/** IFSC: 4 letters (bank), a literal 0, 6 alphanumerics (branch). */
export const ifscSchema = z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Must be an 11-character IFSC');

/** FSSAI licence or registration number: 14 digits. */
export const fssaiSchema = z.string().regex(/^\d{14}$/, 'Must be a 14-digit FSSAI number');

/** Udyam registration number: UDYAM-XX-00-0000000. */
export const udyamSchema = z
  .string()
  .regex(/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, 'Must be a Udyam number (UDYAM-XX-00-0000000)');

/** Corporate Identification Number (21 chars, MCA). */
export const cinSchema = z
  .string()
  .regex(/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, 'Must be a 21-character CIN');

/** LLP Identification Number (AAA-0000). */
export const llpinSchema = z.string().regex(/^[A-Z]{3}-\d{4}$/, 'Must be an LLPIN (AAA-0000)');

/** CIN or LLPIN, depending on the legal entity type. */
export const cinOrLlpinSchema = z.union([cinSchema, llpinSchema]);

/** HSN code: 4, 6 or 8 digits (seller-declared, Plan 02 §4.2). */
export const hsnCodeSchema = z.string().regex(/^(\d{4}|\d{6}|\d{8})$/, 'Must be a 4, 6 or 8-digit HSN code');

/** ISO 3166-1 alpha-2 country code (country of origin; `IN` only in the MVP). */
export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/, 'Must be an ISO 3166-1 alpha-2 code');

/**
 * State / union-territory codes: the ISO 3166-2:IN subdivision suffixes as
 * revised in 2020–2023 (DH for the merged Dadra and Nagar Haveli and Daman and
 * Diu; CG Chhattisgarh, OD Odisha, TG Telangana, UK Uttarakhand). Used for
 * addresses, `gstStateCode`, zone rules (`{states:["KA"]}`) and place of supply.
 */
export const INDIAN_STATE_CODES = [
  'AN', 'AP', 'AR', 'AS', 'BR', 'CH', 'CG', 'DH', 'DL', 'GA', 'GJ', 'HP', 'HR', 'JH',
  'JK', 'KA', 'KL', 'LA', 'LD', 'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'PB', 'PY',
  'RJ', 'SK', 'TG', 'TN', 'TR', 'UK', 'UP', 'WB',
] as const;
export const indianStateCodeSchema = z.enum(INDIAN_STATE_CODES);
export type IndianStateCode = z.infer<typeof indianStateCodeSchema>;

/** Two-digit GST state code (first two characters of a GSTIN) per state. */
export const GST_STATE_CODE_BY_STATE: Readonly<Record<IndianStateCode, string>> = {
  JK: '01', HP: '02', PB: '03', CH: '04', UK: '05', HR: '06', DL: '07', RJ: '08', UP: '09',
  BR: '10', SK: '11', AR: '12', NL: '13', MN: '14', MZ: '15', TR: '16', ML: '17', AS: '18',
  WB: '19', JH: '20', OD: '21', CG: '22', MP: '23', GJ: '24', DH: '26', MH: '27', KA: '29',
  GA: '30', LD: '31', KL: '32', TN: '33', PY: '34', AN: '35', TG: '36', AP: '37', LA: '38',
};

/**
 * Reverse map, including legacy GST codes still found on older registrations
 * (25 = Daman and Diu before the 2020 merger, 28 = undivided Andhra Pradesh).
 */
export const STATE_BY_GST_STATE_CODE: Readonly<Record<string, IndianStateCode>> = {
  ...Object.fromEntries(
    Object.entries(GST_STATE_CODE_BY_STATE).map(([state, code]) => [code, state as IndianStateCode]),
  ),
  '25': 'DH',
  '28': 'AP',
};

const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Computes the GSTIN check character (mod-36, alternating weights 1 and 2) for the first 14 characters. */
export function gstinCheckCharacter(first14: string): string {
  if (first14.length !== 14) throw new Error('GSTIN checksum needs exactly 14 characters');
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = GSTIN_ALPHABET.indexOf(first14.charAt(i));
    if (value < 0) throw new Error('GSTIN contains an invalid character');
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_ALPHABET.charAt((36 - (sum % 36)) % 36);
}

/** True when the GSTIN has the right shape, a known state code and a valid check character. */
export function isValidGstin(gstin: string): boolean {
  if (!GSTIN_REGEX.test(gstin)) return false;
  if (!(gstin.slice(0, 2) in STATE_BY_GST_STATE_CODE)) return false;
  return gstinCheckCharacter(gstin.slice(0, 14)) === gstin.charAt(14);
}

/** State (ISO suffix) a GSTIN is registered in, or null. */
export function gstinStateCode(gstin: string): IndianStateCode | null {
  return STATE_BY_GST_STATE_CODE[gstin.slice(0, 2)] ?? null;
}

/** The PAN embedded in a GSTIN (characters 3–12). */
export function gstinPan(gstin: string): string {
  return gstin.slice(2, 12);
}

export const gstinSchema = z
  .string()
  .regex(GSTIN_REGEX, 'Must be a 15-character GSTIN')
  .refine(isValidGstin, 'GSTIN check character or state code is invalid');

/** GST portal enrolment id for GST-unregistered e-commerce suppliers (Notification 34/2023-CT); format unpublished, so length-bounded only. */
export const gstEnrolmentIdSchema = z.string().trim().min(8).max(32).regex(/^[A-Z0-9]+$/);

/** UPI virtual payment address (manual refunds, Plan 02 §6.7). */
export const upiVpaSchema = z
  .string()
  .regex(/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/, 'Must be a UPI id like name@bank');

/** Bank account number (input only; never echoed back, see `*Last4`). */
export const bankAccountNumberSchema = z.string().regex(/^\d{9,18}$/, 'Must be 9–18 digits');

/** Last four characters of a masked identifier, shown instead of the full value. */
export const last4Schema = z.string().regex(/^[A-Z0-9]{4}$/);
