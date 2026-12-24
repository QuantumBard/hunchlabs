/**
 * Masked PII for staff surfaces (Plan 01 §5.4 `admin.user:read` is masked; full values need
 * `admin.user:pii_reveal` with a reason). Masks keep just enough to confirm identity on a call.
 */

const MASK = '•';

/** `ravi.kumar@gmail.com` → `r•••@gmail.com`. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf('@');
  if (at <= 0) return `${MASK.repeat(3)}`;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local[0]}${MASK.repeat(3)}@${domain}`;
}

/** `+919876543210` → `+91 ••••••3210`. Non-Indian numbers keep the leading `+` and last 4. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return MASK.repeat(4);
  const last4 = digits.slice(-4);
  if (phone.startsWith('+91') && digits.length === 12) return `+91 ${MASK.repeat(6)}${last4}`;
  return `+${MASK.repeat(Math.max(digits.length - 4, 2))}${last4}`;
}

/** `Ravi Kumar` → `R••• K.`; a single name keeps its first letter. */
export function maskName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  const first = `${[...parts[0]!][0]}${MASK.repeat(3)}`;
  if (parts.length === 1) return first;
  const last = [...parts[parts.length - 1]!][0];
  return `${first} ${last}.`;
}

export function maskContact(type: 'phone' | 'email', value: string): string {
  return (type === 'phone' ? maskPhone(value) : maskEmail(value)) ?? MASK.repeat(4);
}

/** Best label for a person in a staff list without revealing PII. */
export function maskedUserLabel(user: { name?: string | null; emailNormalized?: string | null; phoneE164?: string | null; id: string }): string {
  return maskName(user.name) ?? maskEmail(user.emailNormalized) ?? maskPhone(user.phoneE164) ?? `User ${user.id.slice(0, 8)}`;
}

const SENSITIVE_WORDS = new Set([
  'phone',
  'mobile',
  'email',
  'name',
  'address',
  'line1',
  'line2',
  'pan',
  'gstin',
  'aadhaar',
  'account',
  'vpa',
  'upi',
  'ifsc',
  'ip',
  'agent',
  'contact',
  'dob',
  'query',
]);
const SAFE_LAST_WORDS = new Set([
  'hash',
  'masked',
  'last4',
  'type',
  'kind',
  'id',
  'ids',
  'count',
  'code',
  'status',
  'verified',
  'matched',
  'field',
  'fields',
  'role',
  'roles',
  'length',
]);

/** `newContactMasked` → `['new', 'contact', 'masked']`; `user_agent` → `['user', 'agent']`. */
function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_\-.]+/)
    .map((word) => word.toLowerCase())
    .filter(Boolean);
}

export function isSensitiveKey(key: string): boolean {
  const words = keyWords(key);
  if (words.length === 0) return false;
  if (SAFE_LAST_WORDS.has(words[words.length - 1]!)) return false;
  return words.some((word) => SENSITIVE_WORDS.has(word));
}

/**
 * Audit metadata shown to staff: drops values whose key looks like PII unless the key says it is
 * already safe (`…Hash`, `…Masked`, `…Last4`, ids, codes). Nested objects are redacted too.
 */
export function redactAuditMetadata(input: unknown, depth = 0): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      output[key] = '[redacted]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      output[key] = depth >= 3 ? '[nested]' : redactAuditMetadata(value, depth + 1);
    } else {
      output[key] = value;
    }
  }
  return output;
}
