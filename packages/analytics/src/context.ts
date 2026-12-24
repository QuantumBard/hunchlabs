/**
 * Context properties the tracker attaches to every event (Plan 03 §9.2). Pseudonymous ids only:
 * `anonymousId` is the `hl_aid` cookie, `userId` the internal UUID (never a contact detail).
 */
import { type Violation, findPii } from './validate.js';

export const ACTOR_ROLES = ['seller', 'buyer', 'admin', 'anonymous'] as const;
export const REF_TYPES = [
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
] as const;
export const CONTEXT_CHANNELS = ['whatsapp', 'instagram', 'qr', 'email', 'linkedin', 'other'] as const;
export const DEVICE_TYPES = ['mobile', 'tablet', 'desktop', 'server'] as const;

export type ActorRole = (typeof ACTOR_ROLES)[number];
export type RefType = (typeof REF_TYPES)[number];
export type ContextChannel = (typeof CONTEXT_CHANNELS)[number];
export type DeviceType = (typeof DEVICE_TYPES)[number];

export interface AnalyticsContext {
  anonymousId?: string;
  userId?: string;
  sessionId?: string;
  actorRole?: ActorRole;
  refType?: RefType;
  channel?: ContextChannel;
  /** Last touch. */
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /** First touch. */
  firstUtmSource?: string;
  firstUtmMedium?: string;
  firstUtmCampaign?: string;
  deviceType?: DeviceType;
  appVersion?: string;
}

const CONTEXT_KEYS = new Set<keyof AnalyticsContext>([
  'anonymousId',
  'userId',
  'sessionId',
  'actorRole',
  'refType',
  'channel',
  'utmSource',
  'utmMedium',
  'utmCampaign',
  'firstUtmSource',
  'firstUtmMedium',
  'firstUtmCampaign',
  'deviceType',
  'appVersion',
]);

const ENUMS: Partial<Record<keyof AnalyticsContext, readonly string[]>> = {
  actorRole: ACTOR_ROLES,
  refType: REF_TYPES,
  channel: CONTEXT_CHANNELS,
  deviceType: DEVICE_TYPES,
};

export function validateContext(context: AnalyticsContext): Violation[] {
  const violations: Violation[] = [];
  for (const [key, value] of Object.entries(context) as Array<[keyof AnalyticsContext, unknown]>) {
    if (value === undefined) continue;
    if (!CONTEXT_KEYS.has(key)) {
      violations.push({ path: `context.${String(key)}`, reason: 'undeclared context property' });
      continue;
    }
    const allowed = ENUMS[key];
    if (allowed && (typeof value !== 'string' || !allowed.includes(value))) {
      violations.push({ path: `context.${key}`, reason: `must be one of ${allowed.join(', ')}` });
    } else if (typeof value !== 'string' || value.length === 0 || value.length > 64 || /\s/.test(value)) {
      violations.push({ path: `context.${key}`, reason: 'must be a short token' });
    }
  }
  violations.push(...findPii(context, 'context'));
  return violations;
}

/** Drops undefined values (keeps envelopes compact and `exactOptionalPropertyTypes`-friendly). */
export function mergeContext(...parts: Array<AnalyticsContext | undefined>): AnalyticsContext {
  const merged: Record<string, string> = {};
  for (const part of parts) {
    if (!part) continue;
    for (const [key, value] of Object.entries(part)) {
      if (typeof value === 'string') merged[key] = value;
    }
  }
  return merged as AnalyticsContext;
}
