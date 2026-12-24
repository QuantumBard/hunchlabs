import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import {
  type BatchLimits,
  DEFAULT_BATCH_LIMITS,
  DEFAULT_RELEASE_POLICY_CONFIG,
  type FeeSchedule,
  type ReleasePolicyConfig,
  type SellerTier,
} from '@hunchlabs/domain';

import { API_ENV } from '../../../config/api-config.module';

export interface TierCaps {
  maxLiveBatches: number;
  maxBatchTargetMinor: bigint;
  maxAdvanceBps: number;
}

type PolicyEnv = Pick<
  ApiEnv,
  | 'SELLER_CAP_NEW_MINOR'
  | 'SELLER_CAP_ESTABLISHED_MINOR'
  | 'SELLER_CAP_TRUSTED_MINOR'
  | 'SELLER_MAX_LIVE_BATCHES_NEW'
  | 'SELLER_MAX_LIVE_BATCHES_ESTABLISHED'
  | 'SELLER_MAX_LIVE_BATCHES_TRUSTED'
  | 'RELEASE_MAX_ADVANCE_BPS_NEW'
  | 'RELEASE_MAX_ADVANCE_BPS_ESTABLISHED'
  | 'RELEASE_MAX_ADVANCE_BPS_TRUSTED'
  | 'RELEASE_HOLDBACK_BPS'
  | 'BUYER_PROTECTION_CAP_MINOR'
  | 'ADVANCE_BATCH_MAX_PREORDER_MINOR'
  | 'PLATFORM_COMMISSION_BPS'
  | 'GST_ON_PLATFORM_FEE_BPS'
  | 'TCS_RATE_BPS'
  | 'TDS_RATE_BPS'
  | 'HOLDING_PLANNED_MAX_DAYS'
  | 'HOLDING_HARD_MAX_DAYS'
  | 'DELAY_FIRST_MAX_DAYS'
  | 'PAYOUT_ACCOUNT_COOLING_OFF_HOURS'
>;

/**
 * Seller-tier caps, release policy and fee schedule from env (Plan 02 §3.6, §6.4–6.5; D-7).
 * Nothing here is a hard-coded business number: defaults live in `packages/config`.
 */
export function tierCapsFromEnv(env: PolicyEnv, tier: SellerTier): TierCaps {
  switch (tier) {
    case 'NEW':
      return {
        maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_NEW,
        maxBatchTargetMinor: env.SELLER_CAP_NEW_MINOR,
        maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_NEW,
      };
    case 'ESTABLISHED':
      return {
        maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_ESTABLISHED,
        maxBatchTargetMinor: env.SELLER_CAP_ESTABLISHED_MINOR,
        maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_ESTABLISHED,
      };
    case 'TRUSTED':
      return {
        maxLiveBatches: env.SELLER_MAX_LIVE_BATCHES_TRUSTED,
        maxBatchTargetMinor: env.SELLER_CAP_TRUSTED_MINOR,
        maxAdvanceBps: env.RELEASE_MAX_ADVANCE_BPS_TRUSTED,
      };
  }
}

export function releasePolicyConfigFromEnv(env: PolicyEnv, overrides: { trustedMaxAdvanceBps?: number | null } = {}): ReleasePolicyConfig {
  const tier = (name: SellerTier) => {
    const caps = tierCapsFromEnv(env, name);
    const maxAdvanceBps =
      name === 'TRUSTED' && overrides.trustedMaxAdvanceBps !== undefined && overrides.trustedMaxAdvanceBps !== null
        ? Math.min(overrides.trustedMaxAdvanceBps, caps.maxAdvanceBps)
        : caps.maxAdvanceBps;
    return {
      maxAdvanceBps,
      defaultAdvanceBps: Math.min(DEFAULT_RELEASE_POLICY_CONFIG.tiers[name].defaultAdvanceBps, maxAdvanceBps),
      holdbackBps: env.RELEASE_HOLDBACK_BPS,
      maxBatchTargetMinor: caps.maxBatchTargetMinor,
      maxLiveBatches: caps.maxLiveBatches,
    };
  };
  return {
    tiers: { NEW: tier('NEW'), ESTABLISHED: tier('ESTABLISHED'), TRUSTED: tier('TRUSTED') },
    buyerProtectionCapMinor: env.BUYER_PROTECTION_CAP_MINOR,
    advanceBatchMaxPreorderTotalMinor: env.ADVANCE_BATCH_MAX_PREORDER_MINOR,
    advanceRequiresPo: true,
  };
}

export function batchLimitsFromEnv(env: PolicyEnv): BatchLimits {
  return {
    ...DEFAULT_BATCH_LIMITS,
    plannedHoldingMaxDays: env.HOLDING_PLANNED_MAX_DAYS,
    hardHoldingMaxDays: env.HOLDING_HARD_MAX_DAYS,
    maxFirstDelayDays: env.DELAY_FIRST_MAX_DAYS,
  };
}

export function feeScheduleFromEnv(env: PolicyEnv, commissionBps: number = env.PLATFORM_COMMISSION_BPS): FeeSchedule {
  return {
    successFeeBps: commissionBps,
    gstOnFeeBps: env.GST_ON_PLATFORM_FEE_BPS,
    tcsBps: env.TCS_RATE_BPS,
    tdsBps: env.TDS_RATE_BPS,
    tdsBase: 'TAXABLE_VALUE',
    rounding: 'HALF_UP',
  };
}

@Injectable()
export class SellerPolicyService {
  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {}

  tierCaps(tier: SellerTier): TierCaps {
    return tierCapsFromEnv(this.env, tier);
  }

  /** Effective Tranche A ceiling for a seller (TRUSTED may carry an admin override). */
  maxAdvanceBps(tier: SellerTier, override: number | null): number {
    const caps = this.tierCaps(tier);
    return tier === 'TRUSTED' && override !== null ? Math.min(override, caps.maxAdvanceBps) : caps.maxAdvanceBps;
  }

  releasePolicyConfig(trustedMaxAdvanceBps: number | null = null): ReleasePolicyConfig {
    return releasePolicyConfigFromEnv(this.env, { trustedMaxAdvanceBps });
  }

  batchLimits(): BatchLimits {
    return batchLimitsFromEnv(this.env);
  }

  feeSchedule(commissionBps?: number): FeeSchedule {
    return feeScheduleFromEnv(this.env, commissionBps);
  }

  get payoutCoolingOffHours(): number {
    return this.env.PAYOUT_ACCOUNT_COOLING_OFF_HOURS;
  }

  get commissionBps(): number {
    return this.env.PLATFORM_COMMISSION_BPS;
  }

  get buyerTermsVersion(): string {
    return this.env.CURRENT_TERMS_VERSION;
  }
}
