/**
 * Typed feature-flag registry (Plan 01 §15.6, Plan 03 A1.7/G10/G28). Code defaults live here;
 * per-environment overrides live in `feature_flag_overrides` and are applied by the API's
 * FlagService (cached 30 s). Experiments are evaluated server-side and never vary a live batch's
 * terms (Plan 03 §6.5).
 */
export type FeatureFlagKind = 'ops' | 'release' | 'experiment';

export interface FeatureFlagDefinition<TValue extends boolean | string = boolean | string> {
  readonly key: string;
  readonly kind: FeatureFlagKind;
  readonly default: TValue;
  /** Allowed values for string flags. */
  readonly variants?: readonly TValue[];
  /** Plan / team that owns the flag. */
  readonly owner: 'identity' | 'commerce' | 'growth' | 'platform';
  readonly description: string;
  /** Safe to expose through the public `GET /v1/flags` subset. */
  readonly public: boolean;
}

const defineFlag = <const TValue extends boolean | string>(
  definition: FeatureFlagDefinition<TValue>,
): FeatureFlagDefinition<TValue> => definition;

export const FEATURE_FLAG_DEFINITIONS = {
  checkout_mode: defineFlag({
    key: 'checkout_mode',
    kind: 'ops',
    default: 'hold',
    variants: ['hold', 'reservation'],
    owner: 'commerce',
    description: 'Held-upfront checkout vs reservation-only fallback (Plan 03 D3, Plan 01 §13A.5)',
    public: true,
  }),
  checkout_requires_phone_verification: defineFlag({
    key: 'checkout_requires_phone_verification',
    kind: 'ops',
    default: true,
    owner: 'identity',
    description: 'Checkout needs a verified +91 mobile (Plan 01 §15.1 VerifiedGuard)',
    public: true,
  }),
  seller_invite_only: defineFlag({
    key: 'seller_invite_only',
    kind: 'ops',
    default: true,
    owner: 'growth',
    description: 'Seller onboarding requires an invite code during the pilot (Plan 03 G1)',
    public: true,
  }),
  preorders_enabled: defineFlag({
    key: 'preorders_enabled',
    kind: 'ops',
    default: true,
    owner: 'commerce',
    description: 'Kill switch for new pre-orders platform-wide',
    public: true,
  }),
  production_advance_enabled: defineFlag({
    key: 'production_advance_enabled',
    kind: 'ops',
    default: true,
    owner: 'commerce',
    description: 'Tranche A production advances against supplier POs (Plan 02 §6.4, D-4)',
    public: false,
  }),
  whatsapp_otp_enabled: defineFlag({
    key: 'whatsapp_otp_enabled',
    kind: 'release',
    default: false,
    owner: 'identity',
    description: 'WhatsApp OTP channel (Plan 01 §3.3, phase 2)',
    public: true,
  }),
  discovery_page_enabled: defineFlag({
    key: 'discovery_page_enabled',
    kind: 'release',
    default: false,
    owner: 'growth',
    description: 'Public discovery page of live batches (Plan 03)',
    public: true,
  }),
  seller_referrals_enabled: defineFlag({
    key: 'seller_referrals_enabled',
    kind: 'release',
    default: false,
    owner: 'growth',
    description: 'Seller-to-seller referral programme paid in fee credits (Plan 03 G9)',
    public: true,
  }),
  upi_reserve_pay_enabled: defineFlag({
    key: 'upi_reserve_pay_enabled',
    kind: 'release',
    default: false,
    owner: 'commerce',
    description: 'RESERVE_THEN_PAY batches (Plan 02 §5.4)',
    public: true,
  }),
  upi_block_mandate_enabled: defineFlag({
    key: 'upi_block_mandate_enabled',
    kind: 'release',
    default: false,
    owner: 'commerce',
    description: 'UPI single-block-multiple-debit (UPI_BLOCK payment mode, Phase 2)',
    public: false,
  }),
  logistics_shiprocket_enabled: defineFlag({
    key: 'logistics_shiprocket_enabled',
    kind: 'release',
    default: false,
    owner: 'commerce',
    description: 'Shiprocket aggregator integration instead of manual AWB entry (Plan 02 §7)',
    public: false,
  }),
  buyer_digest_enabled: defineFlag({
    key: 'buyer_digest_enabled',
    kind: 'release',
    default: false,
    owner: 'growth',
    description: 'Weekly buyer digest email (Plan 03)',
    public: false,
  }),
  pricing_variant: defineFlag({
    key: 'pricing_variant',
    kind: 'experiment',
    default: 'control',
    variants: ['control', 'founding_zero_fee'],
    owner: 'growth',
    description: 'Seller pricing-page experiment; never applied to a live batch (Plan 03 §6.5)',
    public: false,
  }),
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAG_DEFINITIONS;
export type FeatureFlagValue<K extends FeatureFlagKey> = (typeof FEATURE_FLAG_DEFINITIONS)[K]['default'] extends boolean
  ? boolean
  : NonNullable<(typeof FEATURE_FLAG_DEFINITIONS)[K]['variants']>[number];

/** Flag keys as constants (`FEATURE_FLAGS.CHECKOUT_MODE === 'checkout_mode'`). */
export const FEATURE_FLAGS = {
  CHECKOUT_MODE: 'checkout_mode',
  CHECKOUT_REQUIRES_PHONE_VERIFICATION: 'checkout_requires_phone_verification',
  SELLER_INVITE_ONLY: 'seller_invite_only',
  PREORDERS_ENABLED: 'preorders_enabled',
  PRODUCTION_ADVANCE_ENABLED: 'production_advance_enabled',
  WHATSAPP_OTP_ENABLED: 'whatsapp_otp_enabled',
  DISCOVERY_PAGE_ENABLED: 'discovery_page_enabled',
  SELLER_REFERRALS_ENABLED: 'seller_referrals_enabled',
  UPI_RESERVE_PAY_ENABLED: 'upi_reserve_pay_enabled',
  UPI_BLOCK_MANDATE_ENABLED: 'upi_block_mandate_enabled',
  LOGISTICS_SHIPROCKET_ENABLED: 'logistics_shiprocket_enabled',
  BUYER_DIGEST_ENABLED: 'buyer_digest_enabled',
  PRICING_VARIANT: 'pricing_variant',
} as const satisfies Record<string, FeatureFlagKey>;

export const FEATURE_FLAG_KEYS = Object.keys(FEATURE_FLAG_DEFINITIONS) as FeatureFlagKey[];

export function isFeatureFlagKey(value: string): value is FeatureFlagKey {
  return Object.prototype.hasOwnProperty.call(FEATURE_FLAG_DEFINITIONS, value);
}

/** Validates an override value against the flag's type and variants; returns null when invalid. */
export function coerceFlagValue<K extends FeatureFlagKey>(key: K, value: unknown): FeatureFlagValue<K> | null {
  const definition: FeatureFlagDefinition = FEATURE_FLAG_DEFINITIONS[key];
  if (typeof definition.default === 'boolean') {
    return typeof value === 'boolean' ? (value as FeatureFlagValue<K>) : null;
  }
  if (typeof value !== 'string') return null;
  if (definition.variants && !definition.variants.includes(value)) return null;
  return value as FeatureFlagValue<K>;
}

export function defaultFlagValue<K extends FeatureFlagKey>(key: K): FeatureFlagValue<K> {
  return FEATURE_FLAG_DEFINITIONS[key].default as FeatureFlagValue<K>;
}
