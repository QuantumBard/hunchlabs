/**
 * Analytics event taxonomy (Plan 03 §9.2, Plan 01 §15.4/§15.6). Growth owns the names.
 *
 * Conventions:
 * - Names are `domain.action_in_snake_case`, past tense. Properties are camelCase.
 * - **Ids and buckets only.** No names, phone numbers, emails, addresses, pincodes, free text or
 *   document numbers (GSTIN/FSSAI/PAN). Every property is declared here with a kind, and the
 *   tracker rejects undeclared keys and values that look like PII (`pii.ts`).
 *
 * Each event is a runtime spec; the TypeScript `AnalyticsEvent` union is derived from it, so the
 * compile-time and runtime views cannot drift.
 */
import {
  AMOUNT_BUCKETS,
  AUDIENCE_SIZE_BUCKETS,
  COUNT_BUCKETS,
  DAYS_BUCKETS,
  DAYS_LATE_BUCKETS,
  HOURS_BUCKETS,
  PCT_BUCKETS,
  SHARE_BUCKETS,
  UNITS_BUCKETS,
} from './buckets.js';

// ---------------------------------------------------------------------------------------------
// Property kinds
// ---------------------------------------------------------------------------------------------

/** UUID or another opaque, URL-safe identifier (≤ 64 chars). */
export interface IdProp {
  readonly kind: 'id';
  readonly optional?: true;
}
/** Short machine token: slug, code, version, template key (≤ 64 chars, URL-safe, no spaces). */
export interface TokenProp {
  readonly kind: 'token';
  readonly optional?: true;
}
export interface EnumProp<V extends string = string> {
  readonly kind: 'enum';
  readonly values: readonly V[];
  readonly optional?: true;
}
export interface IntEnumProp<V extends number = number> {
  readonly kind: 'intEnum';
  readonly values: readonly V[];
  readonly optional?: true;
}
/** Integer within an explicit range (days, counts already bucketed upstream). */
export interface IntProp {
  readonly kind: 'int';
  readonly min: number;
  readonly max: number;
  readonly optional?: true;
}
export interface BoolProp {
  readonly kind: 'bool';
  readonly optional?: true;
}
/** List of tokens (≤ 20). */
export interface TokenListProp {
  readonly kind: 'tokens';
  readonly optional?: true;
}

export type PropSpec = IdProp | TokenProp | EnumProp | IntEnumProp | IntProp | BoolProp | TokenListProp;
export type EventSpec = Readonly<Record<string, PropSpec>>;

const id: IdProp = { kind: 'id' };
const token: TokenProp = { kind: 'token' };
const bool: BoolProp = { kind: 'bool' };
const tokens: TokenListProp = { kind: 'tokens' };
const int = (min: number, max: number): IntProp => ({ kind: 'int', min, max });
const oneOf = <const V extends readonly string[]>(...values: V): EnumProp<V[number]> => ({ kind: 'enum', values });
const intOneOf = <const V extends readonly number[]>(...values: V): IntEnumProp<V[number]> => ({
  kind: 'intEnum',
  values,
});
const optional = <P extends PropSpec>(prop: P): P & { readonly optional: true } => ({ ...prop, optional: true });
const bucket = <const V extends readonly string[]>(values: V): EnumProp<V[number]> => ({ kind: 'enum', values });

// ---------------------------------------------------------------------------------------------
// Shared enums
// ---------------------------------------------------------------------------------------------

export const PAGE_TYPES = [
  'home',
  'pricing',
  'batch',
  'maker',
  'guide',
  'category_city',
  'discover',
  'waitlist',
  'legal',
  'seller_dashboard',
] as const;
export const ROLES = ['seller', 'buyer'] as const;
export const SIGNUP_METHODS = ['phone_otp', 'email', 'google'] as const;
export const CONSENT_PURPOSES = [
  'hunchlabs_marketing',
  'share_with_seller',
  'whatsapp_updates',
  'review_publish',
  'terms_of_service',
  'privacy_notice',
  'reservation_terms',
] as const;
export const CONSENT_CHANNELS = ['email', 'whatsapp', 'sms', 'web'] as const;
export const MESSAGE_CHANNELS = ['email', 'whatsapp', 'sms'] as const;
export const REFERRAL_PROGRAMMES = ['seller_to_seller', 'buyer_to_buyer', 'creator'] as const;
export const PAYMENT_METHOD_TYPES = ['upi', 'upi_reserve', 'card', 'netbanking', 'wallet'] as const;

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------

export const ANALYTICS_EVENTS = {
  'page.viewed': { pageType: oneOf(...PAGE_TYPES), pageId: optional(token) },

  'waitlist.joined': {
    role: oneOf(...ROLES),
    categoryHint: optional(token),
    audienceSizeBucket: optional(bucket(AUDIENCE_SIZE_BUCKETS)),
    hasReferralCode: bool,
  },
  'waitlist.invited': { role: oneOf(...ROLES), cohort: token },
  'waitlist.form_started': { role: oneOf(...ROLES) },
  'invite_code.redeemed': { role: oneOf(...ROLES) },

  'auth.signup_started': { method: oneOf(...SIGNUP_METHODS), role: oneOf(...ROLES, 'unknown') },
  'auth.signup_completed': { method: oneOf(...SIGNUP_METHODS), role: oneOf(...ROLES, 'unknown') },

  'consent.granted': {
    purpose: oneOf(...CONSENT_PURPOSES),
    channel: oneOf(...CONSENT_CHANNELS),
    surface: token,
    noticeVersion: token,
  },
  'consent.withdrawn': { purpose: oneOf(...CONSENT_PURPOSES), channel: oneOf(...CONSENT_CHANNELS) },

  'organisation.created': {
    organisationId: id,
    source: token,
    categoryHint: token,
    audienceSizeBucket: bucket(AUDIENCE_SIZE_BUCKETS),
  },
  'organisation.verification_submitted': { organisationId: id, docTypes: tokens },
  'organisation.verified': { organisationId: id, badges: tokens },
  'product.created': { organisationId: id, productId: id, category: token },

  'batch.draft_created': {
    organisationId: id,
    batchId: id,
    productId: id,
    goalAmountBucket: bucket(AMOUNT_BUCKETS),
    goalUnitsBucket: bucket(UNITS_BUCKETS),
  },
  'batch.goal_calculator_used': {
    surface: oneOf('builder', 'public'),
    suggestedUnitsBucket: bucket(UNITS_BUCKETS),
    chosenUnitsBucket: optional(bucket(UNITS_BUCKETS)),
  },
  'batch.submitted': { batchId: id },
  'batch.approved': { batchId: id },
  'batch.rejected': { batchId: id, reasonCode: token },
  'batch.interest_registered': { batchId: optional(id), organisationId: id },
  'batch.interest_notified': { batchId: id, recipientsBucket: bucket(COUNT_BUCKETS) },
  'batch.interest_converted': { batchId: id },
  'batch.launched': {
    batchId: id,
    durationDays: int(1, 120),
    goalAmountBucket: bucket(AMOUNT_BUCKETS),
    hadInterestList: bool,
    interestCountBucket: bucket(COUNT_BUCKETS),
  },
  'batch.share_link_copied': { batchId: id },
  'batch.launch_kit_downloaded': {
    batchId: id,
    assetType: oneOf('story_image', 'qr_poster', 'whatsapp_text', 'caption'),
  },
  'batch.milestone_reached': { batchId: id, milestonePct: intOneOf(25, 50, 75, 90, 100), daysSinceLaunch: int(0, 365) },
  'batch.goal_met': {
    batchId: id,
    daysToFill: int(0, 365),
    buyerCountBucket: bucket(COUNT_BUCKETS),
    platformSourcedShareBucket: bucket(SHARE_BUCKETS),
  },
  'batch.extended': { batchId: id, extraDays: int(1, 60) },
  'batch.goal_missed': { batchId: id, finalPctBucket: bucket(PCT_BUCKETS) },
  'batch.production_confirmed': { batchId: id },
  'batch.dispatched': { batchId: id, daysVsPromise: int(-365, 365) },
  'batch.featured': { batchId: id, surface: token },
  'batch.report_ready': { batchId: id },

  'preorder.checkout_started': { batchId: id },
  'preorder.checkout_succeeded': {
    batchId: id,
    preorderId: id,
    amountBucket: bucket(AMOUNT_BUCKETS),
    unitsBucket: bucket(UNITS_BUCKETS),
    paymentMethodType: oneOf(...PAYMENT_METHOD_TYPES),
    isRepeatBuyer: bool,
    isGift: bool,
  },
  'preorder.checkout_failed': { batchId: id, failureCode: token },
  'preorder.cancelled': {
    batchId: id,
    preorderId: id,
    by: oneOf('buyer', 'system', 'admin'),
    reasonCode: token,
  },
  'preorder.refund_issued': {
    batchId: id,
    preorderId: id,
    reason: oneOf('goal_missed', 'late_dispatch', 'cancelled', 'dispute'),
    hoursToInitiateBucket: bucket(HOURS_BUCKETS),
    daysToRefundBucket: bucket(DAYS_BUCKETS),
  },
  'preorder.delivered': { batchId: id, preorderId: id, daysLateBucket: bucket(DAYS_LATE_BUCKETS) },
  'preorder.completed': { batchId: id, preorderId: id },

  'payout.released': { batchId: id, tranche: oneOf('advance', 'main', 'holdback'), amountBucket: bucket(AMOUNT_BUCKETS) },

  'review.submitted': {
    batchId: id,
    organisationId: id,
    rating: intOneOf(1, 2, 3, 4, 5),
    hasPhoto: bool,
    publishConsent: bool,
  },
  'maker.followed': { organisationId: id, surface: token },
  'recommendation.clicked': { fromBatchId: id, toBatchId: id },

  'referral.code_shared': { programme: oneOf(...REFERRAL_PROGRAMMES) },
  'referral.attributed': { programme: oneOf(...REFERRAL_PROGRAMMES), refereeRole: oneOf(...ROLES) },
  'referral.reward_granted': {
    programme: oneOf(...REFERRAL_PROGRAMMES),
    rewardType: oneOf('fee_credit', 'coupon'),
    amountBucket: bucket(AMOUNT_BUCKETS),
  },

  'message.sent': {
    channel: oneOf(...MESSAGE_CHANNELS),
    templateKey: token,
    category: oneOf('utility', 'marketing', 'authentication'),
    audienceRole: oneOf(...ROLES),
  },
  'message.clicked': { channel: oneOf(...MESSAGE_CHANNELS), templateKey: token },
  'message.opted_out': { channel: oneOf(...MESSAGE_CHANNELS) },

  'billing.fee_charged': {
    organisationId: id,
    batchId: id,
    feeType: oneOf('success_fee', 'launch_fee', 'boost'),
    amountBucket: bucket(AMOUNT_BUCKETS),
  },
  /** Seller-fee checkout (kept from the original taxonomy). */
  'billing.checkout_succeeded': { organisationId: id, currency: oneOf('INR') },

  'experiment.exposed': { flag: token, variant: token },
} as const satisfies Record<string, EventSpec>;

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENTS;
export const ANALYTICS_EVENT_NAMES = Object.keys(ANALYTICS_EVENTS) as AnalyticsEventName[];

// ---------------------------------------------------------------------------------------------
// Derived types
// ---------------------------------------------------------------------------------------------

type ValueOf<P> = P extends EnumProp<infer V>
  ? V
  : P extends IntEnumProp<infer N>
    ? N
    : P extends IntProp
      ? number
      : P extends BoolProp
        ? boolean
        : P extends TokenListProp
          ? readonly string[]
          : string;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type PropsOf<S extends EventSpec> = Simplify<
  { -readonly [K in keyof S as S[K] extends { optional: true } ? never : K]: ValueOf<S[K]> } & {
    -readonly [K in keyof S as S[K] extends { optional: true } ? K : never]?: ValueOf<S[K]>;
  }
>;

export type AnalyticsEventProperties<N extends AnalyticsEventName> = PropsOf<(typeof ANALYTICS_EVENTS)[N]>;

export type AnalyticsEvent = {
  [N in AnalyticsEventName]: { name: N; properties: AnalyticsEventProperties<N> };
}[AnalyticsEventName];

export type AnalyticsEventOf<N extends AnalyticsEventName> = Extract<AnalyticsEvent, { name: N }>;

/** Old research-era names → current names (Plan 03 §9.2). Never emit the old ones. */
export const RENAMED_EVENTS = {
  'workspace.created': 'organisation.created',
  'campaign.draft_created': 'batch.draft_created',
  'campaign.submitted': 'batch.submitted',
  'campaign.launched': 'batch.launched',
  'response.submitted': 'preorder.checkout_succeeded',
  'report.ready': 'batch.report_ready',
} as const satisfies Record<string, AnalyticsEventName>;
