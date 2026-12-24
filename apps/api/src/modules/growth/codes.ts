import { randomInt } from 'node:crypto';

/**
 * Code formats (Plan 03 G1/G9). Crockford base32 (no I, L, O, U) so codes survive being read
 * aloud or typed from a WhatsApp message.
 *
 * - Invite codes: `HL-XXXXX-XXXXX` (50 random bits), redeemed once per use.
 * - Referral codes (user/organisation): 8 random characters (40 bits).
 * - Waitlist share codes: `W` + the entry id in base32 (27 characters). Reversible, so no extra
 *   column is needed and a code can only point at a real entry.
 */
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DECODE = new Map([...CROCKFORD_ALPHABET].map((char, index) => [char, BigInt(index)]));

export function randomCrockford(length: number, random: (max: number) => number = randomInt): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += CROCKFORD_ALPHABET[random(CROCKFORD_ALPHABET.length)];
  return out;
}

export function generateInviteCode(random?: (max: number) => number): string {
  return `HL-${randomCrockford(5, random)}-${randomCrockford(5, random)}`;
}

export function generateReferralCode(random?: (max: number) => number): string {
  // Never 27 characters starting with W, so it cannot be mistaken for a waitlist share code.
  return randomCrockford(8, random);
}

const WAITLIST_PREFIX = 'W';
const WAITLIST_CODE_BODY = 26;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeWaitlistCode(entryId: string): string {
  if (!UUID.test(entryId)) throw new Error('Waitlist entry ids are UUIDs');
  let value = BigInt(`0x${entryId.replace(/-/g, '')}`);
  let body = '';
  for (let i = 0; i < WAITLIST_CODE_BODY; i += 1) {
    body = CROCKFORD_ALPHABET[Number(value & 31n)] + body;
    value >>= 5n;
  }
  return `${WAITLIST_PREFIX}${body}`;
}

export function isWaitlistCode(code: string): boolean {
  return code.length === WAITLIST_CODE_BODY + 1 && code.toUpperCase().startsWith(WAITLIST_PREFIX);
}

/** Entry id for a waitlist share code, or `null` when the code is malformed. */
export function decodeWaitlistCode(code: string): string | null {
  const normalised = code.trim().toUpperCase();
  if (!isWaitlistCode(normalised)) return null;
  let value = 0n;
  for (const char of normalised.slice(1)) {
    const digit = DECODE.get(char);
    if (digit === undefined) return null;
    value = (value << 5n) | digit;
  }
  if (value >> 128n !== 0n) return null;
  const hex = value.toString(16).padStart(32, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** `priya@gmail.com` → `p***@g***.com` (staff surfaces never show raw contacts). */
export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [local = '', domain = ''] = email.split('@');
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`;
}

/** `+919876543210` → `+9198******10`. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length <= 7) return '***';
  return `${phone.slice(0, 5)}${'*'.repeat(phone.length - 7)}${phone.slice(-2)}`;
}
