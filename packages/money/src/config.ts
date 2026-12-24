import type { CommercePolicyEnv } from '@hunchlabs/config';
import { DEFAULT_RELEASE_POLICY_CONFIG, type FeeSchedule, type ReleasePolicyConfig } from '@hunchlabs/domain';

/**
 * Money-engine configuration. Every policy number comes from `commercePolicyEnvSchema`
 * (`packages/config/src/env.ts`) so the API and the worker read identical values; provider
 * settings come from the app env (PAYMENT_PROVIDER, keys, webhook secret).
 */
export type PaymentProviderName = 'mock' | 'razorpay' | 'payu' | 'cashfree';

export interface MoneyProviderSettings {
  provider: PaymentProviderName;
  keyId: string | null;
  keySecret: string | null;
  webhookSecret: string | null;
  /** Staging/production: dev-only routes and mock defaults are refused. */
  hosted: boolean;
}

export interface MoneyConfig {
  commissionBps: number;
  gstOnFeeBps: number;
  tcsBps: number;
  tdsBps: number;
  releaseConfig: ReleasePolicyConfig;
  releaseHoldbackBps: number;
  paymentGraceMinutes: number;
  reservationTtlMinutes: number;
  payoutAccountCoolingOffHours: number;
  holdingPlannedMaxDays: number;
  holdingHardMaxDays: number;
  buyerProtectionReserveBps: number;
  refundMaxAttempts: number;
  refundRetryWindowHours: number;
  spendProofBusinessDays: number;
  delayFirstMaxDays: number;
  delayResponseDays: number;
  deemedDeliveryDays: number;
  grievanceAckHours: number;
  grievanceResolveDays: number;
  reconRiskHoldDiffMinor: bigint;
  reconRiskHoldPreorders: number;
  provider: MoneyProviderSettings;
}

/** Dev/test defaults for the mock provider's secrets (refused in hosted environments). */
export const MOCK_DEFAULT_KEY_ID = 'mock_key_id';
export const MOCK_DEFAULT_KEY_SECRET = 'mock-key-secret-for-local-dev-only';
export const MOCK_DEFAULT_WEBHOOK_SECRET = 'mock-webhook-secret-for-local-dev-only';

export interface MoneyEnvInput extends CommercePolicyEnv {
  PAYMENT_PROVIDER: PaymentProviderName;
  PAYMENT_PROVIDER_KEY_ID?: string | undefined;
  PAYMENT_PROVIDER_KEY_SECRET?: string | undefined;
  PAYMENT_WEBHOOK_SECRET?: string | undefined;
}

export function moneyConfigFromEnv(env: MoneyEnvInput, options: { hosted: boolean }): MoneyConfig {
  const tiers = {
    NEW: {
      ...DEFAULT_RELEASE_POLICY_CONFIG.tiers.NEW,
      maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_NEW,
      defaultAdvanceBps: Math.min(DEFAULT_RELEASE_POLICY_CONFIG.tiers.NEW.defaultAdvanceBps, env.RELEASE_MAX_ADVANCE_BPS_NEW),
      holdbackBps: env.RELEASE_HOLDBACK_BPS,
      maxBatchTargetMinor: env.SELLER_CAP_NEW_MINOR,
      maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_NEW,
    },
    ESTABLISHED: {
      ...DEFAULT_RELEASE_POLICY_CONFIG.tiers.ESTABLISHED,
      maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_ESTABLISHED,
      defaultAdvanceBps: Math.min(
        DEFAULT_RELEASE_POLICY_CONFIG.tiers.ESTABLISHED.defaultAdvanceBps,
        env.RELEASE_MAX_ADVANCE_BPS_ESTABLISHED,
      ),
      holdbackBps: env.RELEASE_HOLDBACK_BPS,
      maxBatchTargetMinor: env.SELLER_CAP_ESTABLISHED_MINOR,
      maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_ESTABLISHED,
    },
    TRUSTED: {
      ...DEFAULT_RELEASE_POLICY_CONFIG.tiers.TRUSTED,
      maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_TRUSTED,
      defaultAdvanceBps: Math.min(DEFAULT_RELEASE_POLICY_CONFIG.tiers.TRUSTED.defaultAdvanceBps, env.RELEASE_MAX_ADVANCE_BPS_TRUSTED),
      holdbackBps: env.RELEASE_HOLDBACK_BPS,
      maxBatchTargetMinor: env.SELLER_CAP_TRUSTED_MINOR,
      maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_TRUSTED,
    },
  } as const;
  const isMock = env.PAYMENT_PROVIDER === 'mock';
  return {
    commissionBps: env.PLATFORM_COMMISSION_BPS,
    gstOnFeeBps: env.GST_ON_PLATFORM_FEE_BPS,
    tcsBps: env.TCS_RATE_BPS,
    tdsBps: env.TDS_RATE_BPS,
    releaseConfig: {
      tiers,
      buyerProtectionCapMinor: env.BUYER_PROTECTION_CAP_MINOR,
      advanceBatchMaxPreorderTotalMinor: env.ADVANCE_BATCH_MAX_PREORDER_MINOR,
      advanceRequiresPo: true,
    },
    releaseHoldbackBps: env.RELEASE_HOLDBACK_BPS,
    paymentGraceMinutes: env.PAYMENT_GRACE_MINUTES,
    reservationTtlMinutes: env.RESERVATION_TTL_MINUTES,
    payoutAccountCoolingOffHours: env.PAYOUT_ACCOUNT_COOLING_OFF_HOURS,
    holdingPlannedMaxDays: env.HOLDING_PLANNED_MAX_DAYS,
    holdingHardMaxDays: env.HOLDING_HARD_MAX_DAYS,
    buyerProtectionReserveBps: env.BUYER_PROTECTION_RESERVE_BPS,
    refundMaxAttempts: env.REFUND_MAX_ATTEMPTS,
    refundRetryWindowHours: env.REFUND_RETRY_WINDOW_HOURS,
    spendProofBusinessDays: env.SPEND_PROOF_BUSINESS_DAYS,
    delayFirstMaxDays: env.DELAY_FIRST_MAX_DAYS,
    delayResponseDays: env.DELAY_RESPONSE_DAYS,
    deemedDeliveryDays: env.DEEMED_DELIVERY_DAYS,
    grievanceAckHours: env.GRIEVANCE_ACK_HOURS,
    grievanceResolveDays: env.GRIEVANCE_RESOLVE_DAYS,
    reconRiskHoldDiffMinor: env.RECON_RISK_HOLD_DIFF_MINOR,
    reconRiskHoldPreorders: env.RECON_RISK_HOLD_PREORDERS,
    provider: {
      provider: env.PAYMENT_PROVIDER,
      keyId: env.PAYMENT_PROVIDER_KEY_ID ?? (isMock && !options.hosted ? MOCK_DEFAULT_KEY_ID : null),
      keySecret: env.PAYMENT_PROVIDER_KEY_SECRET ?? (isMock && !options.hosted ? MOCK_DEFAULT_KEY_SECRET : null),
      webhookSecret: env.PAYMENT_WEBHOOK_SECRET ?? (isMock && !options.hosted ? MOCK_DEFAULT_WEBHOOK_SECRET : null),
      hosted: options.hosted,
    },
  };
}

/** Fee schedule for a batch: commission from the immutable terms, taxes from env. */
export function feeScheduleFor(config: MoneyConfig, commissionBps: number): FeeSchedule {
  return {
    successFeeBps: commissionBps,
    gstOnFeeBps: config.gstOnFeeBps,
    tcsBps: config.tcsBps,
    tdsBps: config.tdsBps,
    tdsBase: 'TAXABLE_VALUE',
    rounding: 'HALF_UP',
  };
}
