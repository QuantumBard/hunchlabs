/**
 * Outbox → analytics mapping for the worker (Plan 03 §9.2 table; Plan 01 §15.4). Events whose
 * analytics properties are fully derivable from the outbox payload are mapped here; the rest
 * need enrichment from the database (bucketed) and are listed by name only.
 */
import type { AnalyticsContext } from './context.js';
import type { AnalyticsEvent, AnalyticsEventName } from './events.js';

export const OUTBOX_TO_ANALYTICS_EVENT = {
  'batch.progress_milestone': 'batch.milestone_reached',
  'batch.funded': 'batch.goal_met',
  'batch.failed': 'batch.goal_missed',
  'batch.dispatched': 'batch.dispatched',
  'preorder.confirmed': 'preorder.checkout_succeeded',
  'preorder.refunded': 'preorder.refund_issued',
  'preorder.delivered': 'preorder.delivered',
  'preorder.completed': 'preorder.completed',
  'payout.released': 'payout.released',
  'user.registered': 'auth.signup_completed',
  'consent.granted': 'consent.granted',
  'consent.withdrawn': 'consent.withdrawn',
  'waitlist.joined': 'waitlist.joined',
  'waitlist.invited': 'waitlist.invited',
  'invite_code.redeemed': 'invite_code.redeemed',
  'referral.attributed': 'referral.attributed',
} as const satisfies Record<string, AnalyticsEventName>;

export type MappableOutboxEvent = keyof typeof OUTBOX_TO_ANALYTICS_EVENT;

export interface MappedAnalyticsEvent {
  event: AnalyticsEvent;
  context: AnalyticsContext;
}

type Payload = Record<string, unknown>;
const str = (value: unknown): string | undefined => (typeof value === 'string' && value.length > 0 ? value : undefined);

const SIGNUP_METHOD: Record<string, 'phone_otp' | 'email' | 'google'> = {
  phone_otp: 'phone_otp',
  email_otp: 'email',
  google: 'google',
};

const PROGRAMME_ROLE = { seller_to_seller: 'seller', buyer_to_buyer: 'buyer', creator: 'buyer' } as const;
type Programme = keyof typeof PROGRAMME_ROLE;
const CONSENT_PURPOSES = new Set([
  'hunchlabs_marketing',
  'share_with_seller',
  'whatsapp_updates',
  'review_publish',
  'terms_of_service',
  'privacy_notice',
  'reservation_terms',
]);
type ConsentPurpose = Extract<AnalyticsEvent, { name: 'consent.granted' }>['properties']['purpose'];
type ConsentChannel = Extract<AnalyticsEvent, { name: 'consent.granted' }>['properties']['channel'];

function consentChannel(value: unknown): ConsentChannel {
  return value === 'email' || value === 'whatsapp' || value === 'sms' ? value : 'web';
}

/**
 * Maps the payload-only events; returns `null` for events that need enrichment (the worker
 * looks those up and buckets them) or when the payload is not what the contract promises.
 */
export function mapOutboxEvent(eventType: string, payload: Payload): MappedAnalyticsEvent | null {
  switch (eventType) {
    case 'user.registered': {
      const userId = str(payload.userId);
      const method = SIGNUP_METHOD[str(payload.signupMethod) ?? ''];
      if (!userId || !method) return null;
      const intent = str(payload.primaryIntent);
      const role = intent === 'SELLER' ? 'seller' : intent === 'BUYER' ? 'buyer' : 'unknown';
      const anonymousId = str(payload.anonymousId);
      return {
        event: { name: 'auth.signup_completed', properties: { method, role } },
        context: { userId, ...(anonymousId ? { anonymousId } : {}) },
      };
    }
    case 'consent.granted':
    case 'consent.withdrawn': {
      const subjectId = str(payload.subjectId);
      const purpose = str(payload.purpose);
      if (!subjectId || !purpose || !CONSENT_PURPOSES.has(purpose)) return null;
      const context: AnalyticsContext = payload.subjectType === 'USER' ? { userId: subjectId } : { anonymousId: subjectId };
      if (eventType === 'consent.withdrawn') {
        return {
          event: {
            name: 'consent.withdrawn',
            properties: { purpose: purpose as ConsentPurpose, channel: consentChannel(payload.channel) },
          },
          context,
        };
      }
      const surface = str(payload.surface);
      const noticeVersion = str(payload.noticeVersion);
      if (!surface || !noticeVersion) return null;
      return {
        event: {
          name: 'consent.granted',
          properties: { purpose: purpose as ConsentPurpose, channel: consentChannel(payload.channel), surface, noticeVersion },
        },
        context,
      };
    }
    case 'invite_code.redeemed': {
      const userId = str(payload.userId);
      if (!userId) return null;
      return {
        event: { name: 'invite_code.redeemed', properties: { role: payload.role === 'SELLER' ? 'seller' : 'buyer' } },
        context: { userId },
      };
    }
    case 'referral.attributed': {
      const userId = str(payload.refereeUserId);
      const programme = str(payload.programme) as Programme | undefined;
      if (!userId || !programme || !(programme in PROGRAMME_ROLE)) return null;
      return {
        event: { name: 'referral.attributed', properties: { programme, refereeRole: PROGRAMME_ROLE[programme] } },
        context: { userId },
      };
    }
    case 'batch.progress_milestone':
    case 'batch.funded':
    case 'batch.failed':
    case 'batch.dispatched':
    case 'preorder.confirmed':
    case 'preorder.refunded':
    case 'preorder.delivered':
    case 'preorder.completed':
    case 'payout.released':
    case 'waitlist.joined':
    case 'waitlist.invited':
      // Need enrichment (days, buckets, role of the waitlist entry): mapped in the worker.
      return null;
    default:
      return null;
  }
}
