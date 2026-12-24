/**
 * Runtime validation: every property must be declared by the event spec, and no value may look
 * like personal data (Plan 01 §15.6 `assertNoPii`, Plan 03 §9.2 "ids and buckets only").
 */
import { ANALYTICS_EVENTS, type AnalyticsEvent, type EventSpec, type PropSpec } from './events.js';

/**
 * Words that may never name a property, in events or context. Matched against the key's
 * camelCase/snake_case segments (`buyerEmail` → `buyer`, `email`), so `recipientsBucket` or
 * `companyId` are fine while `clientIp`, `panNumber` or `contactName` are rejected.
 */
export const FORBIDDEN_KEY_SEGMENTS = [
  'email',
  'phone',
  'mobile',
  'msisdn',
  'name',
  'address',
  'pincode',
  'postcode',
  'zip',
  'gstin',
  'pan',
  'fssai',
  'aadhaar',
  'ip',
  'password',
  'otp',
  'message',
  'comment',
  'note',
  'text',
] as const;

/** Long forbidden words also matched anywhere in the normalised key (`userAgent`, `e_mail`). */
const FORBIDDEN_KEY_SUBSTRINGS = ['email', 'phone', 'address', 'pincode', 'gstin', 'aadhaar', 'password', 'useragent'];

function keySegments(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((segment) => segment.toLowerCase());
}

export function isForbiddenKey(key: string): boolean {
  const segments = keySegments(key);
  if (segments.some((segment) => (FORBIDDEN_KEY_SEGMENTS as readonly string[]).includes(segment))) return true;
  const normalised = segments.join('');
  return FORBIDDEN_KEY_SUBSTRINGS.some((word) => normalised.includes(word));
}

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** Ten or more digits in a row (Indian mobile, Aadhaar, account numbers). */
const LONG_DIGITS = /\d{10,}/;
/** Formatted numbers: `98765 43210`, `+91-98765-43210`, `+44 20 7946 0958` (dates stay allowed). */
const PHONE_FORMATTED = /(?:(?:\+?91[\s-]*)?[6-9]\d{4}[\s-]+\d{5}(?!\d))|(?:\+\d[\d\s-]{8,}\d)/;
const PAN = /\b[A-Z]{5}\d{4}[A-Z]\b/i;
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i;
const PINCODE = /^\d{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9._:~<>+-]+$/;
export const MAX_STRING_LENGTH = 64;
const MAX_LIST_LENGTH = 20;

export interface Violation {
  path: string;
  reason: string;
}

/** Why a string value looks like PII, or `null`. */
export function piiReason(value: string): string | null {
  if (EMAIL.test(value)) return 'looks like an email address';
  if (UUID.test(value)) return null;
  if (LONG_DIGITS.test(value) || PHONE_FORMATTED.test(value)) return 'looks like a phone or account number';
  if (GSTIN.test(value)) return 'looks like a GSTIN';
  if (PAN.test(value)) return 'looks like a PAN';
  if (PINCODE.test(value)) return 'looks like a pincode';
  if (value.length > MAX_STRING_LENGTH) return `free text longer than ${MAX_STRING_LENGTH} characters`;
  if (/\s/.test(value)) return 'free text (contains whitespace)';
  return null;
}

/** Deep scan of any value for PII-looking strings and forbidden keys. */
export function findPii(value: unknown, path = ''): Violation[] {
  if (typeof value === 'string') {
    const reason = piiReason(value);
    return reason ? [{ path: path || '(value)', reason }] : [];
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => findPii(item, `${path}[${index}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
      const childPath = path ? `${path}.${key}` : key;
      const own = isForbiddenKey(key) ? [{ path: childPath, reason: 'forbidden property name' }] : [];
      return [...own, ...findPii(child, childPath)];
    });
  }
  return [];
}

export class AnalyticsValidationError extends Error {
  constructor(
    public readonly eventName: string,
    public readonly violations: Violation[],
  ) {
    super(`Invalid analytics event "${eventName}": ${violations.map((v) => `${v.path} ${v.reason}`).join('; ')}`);
    this.name = 'AnalyticsValidationError';
  }
}

/** Throws when anything in `value` looks like personal data. */
export function assertNoPii(value: unknown, label = 'analytics payload'): void {
  const violations = findPii(value);
  if (violations.length > 0) throw new AnalyticsValidationError(label, violations);
}

function checkProp(path: string, spec: PropSpec, value: unknown): Violation[] {
  switch (spec.kind) {
    case 'id':
    case 'token':
      if (typeof value !== 'string' || value.length === 0) return [{ path, reason: 'must be a non-empty string' }];
      if (value.length > MAX_STRING_LENGTH) return [{ path, reason: `longer than ${MAX_STRING_LENGTH} characters` }];
      if (!TOKEN.test(value)) return [{ path, reason: 'must be an id or token (no spaces or free text)' }];
      return [];
    case 'enum':
      return typeof value === 'string' && spec.values.includes(value)
        ? []
        : [{ path, reason: `must be one of ${spec.values.join(', ')}` }];
    case 'intEnum':
      return typeof value === 'number' && spec.values.includes(value)
        ? []
        : [{ path, reason: `must be one of ${spec.values.join(', ')}` }];
    case 'int':
      return typeof value === 'number' && Number.isInteger(value) && value >= spec.min && value <= spec.max
        ? []
        : [{ path, reason: `must be an integer in [${spec.min}, ${spec.max}]` }];
    case 'bool':
      return typeof value === 'boolean' ? [] : [{ path, reason: 'must be a boolean' }];
    case 'tokens':
      if (!Array.isArray(value) || value.length > MAX_LIST_LENGTH) {
        return [{ path, reason: `must be a list of at most ${MAX_LIST_LENGTH} tokens` }];
      }
      return value.flatMap((item, index) => checkProp(`${path}[${index}]`, { kind: 'token' }, item));
  }
}

/** All problems with an event: unknown name, undeclared/missing/invalid properties, PII. */
export function validateEvent(event: { name: string; properties: Record<string, unknown> }): Violation[] {
  const spec = (ANALYTICS_EVENTS as Record<string, EventSpec>)[event.name];
  if (!spec) return [{ path: 'name', reason: 'unknown event name' }];
  if (!event.properties || typeof event.properties !== 'object' || Array.isArray(event.properties)) {
    return [{ path: 'properties', reason: 'must be an object' }];
  }
  const violations: Violation[] = [];
  for (const [key, value] of Object.entries(event.properties)) {
    if (value === undefined) continue;
    const propSpec = spec[key];
    if (!propSpec) {
      violations.push({ path: `properties.${key}`, reason: 'undeclared property' });
      continue;
    }
    violations.push(...checkProp(`properties.${key}`, propSpec, value));
  }
  for (const [key, propSpec] of Object.entries(spec)) {
    if (!propSpec.optional && event.properties[key] === undefined) {
      violations.push({ path: `properties.${key}`, reason: 'required' });
    }
  }
  violations.push(...findPii(event.properties, 'properties'));
  return violations;
}

/** Narrowing guard for untyped input (e.g. events relayed from the browser). */
export function isValidEvent(event: { name: string; properties: Record<string, unknown> }): event is AnalyticsEvent {
  return validateEvent(event).length === 0;
}
