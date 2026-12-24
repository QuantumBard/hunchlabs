import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AUDIENCE_SIZE_BUCKETS } from '@hunchlabs/analytics';
import { commercePolicyEnvSchema } from '@hunchlabs/config';
import { WAITLIST_CATEGORY_HINTS, audienceSizeBucketSchema } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { CATEGORIES, DEFAULT_RELEASE, EXAMPLES, MARKETING_ROUTES, PRICING } from '@/app/(marketing)/_lib/site';
import { AUDIENCE_OPTIONS } from '@/app/waitlist/_lib/waitlist-payload';

const policy = commercePolicyEnvSchema.parse({});
const APP = resolve(__dirname, '../../src/app');

describe('marketing constants match the commerce policy defaults', () => {
  it('fees', () => {
    expect(PRICING.successFeeBps).toBe(policy.PLATFORM_COMMISSION_BPS);
    expect(PRICING.gstOnFeeBps).toBe(policy.GST_ON_PLATFORM_FEE_BPS);
    expect(PRICING.buyerFeeRupees).toBe(0);
  });

  it('release schedule and Buyer Protection', () => {
    expect(DEFAULT_RELEASE.advanceMaxBps).toBe(policy.RELEASE_MAX_ADVANCE_BPS_NEW);
    expect(DEFAULT_RELEASE.holdbackBps).toBe(policy.RELEASE_HOLDBACK_BPS);
    expect(DEFAULT_RELEASE.advanceMaxBps + DEFAULT_RELEASE.dispatchBps + DEFAULT_RELEASE.holdbackBps).toBe(10_000);
    expect(BigInt(DEFAULT_RELEASE.buyerProtectionCapRupees) * 100n).toBe(policy.BUYER_PROTECTION_CAP_MINOR);
  });

  it('examples add up, and the canonical ₹2,45,000 example is above the new-seller cap', () => {
    const { firstBatch, established } = EXAMPLES;
    expect(firstBatch.units * firstBatch.unitPriceRupees).toBe(firstBatch.goalRupees);
    expect(firstBatch.advanceRupees).toBe((firstBatch.goalRupees * DEFAULT_RELEASE.advanceMaxBps) / 10_000);
    expect(BigInt(firstBatch.goalRupees) * 100n).toBeLessThanOrEqual(policy.SELLER_CAP_NEW_MINOR);
    expect(established.units * established.unitPriceRupees).toBe(established.goalRupees);
    expect(established.goalRupees).toBe(245_000);
    expect(BigInt(established.goalRupees) * 100n).toBeGreaterThan(policy.SELLER_CAP_NEW_MINOR);
    expect(established.label.toLowerCase()).toContain('established');
  });
});

describe('categories and buckets stay in sync across packages', () => {
  it('offers only the 2027 launch categories, all known to the waitlist API', () => {
    const ids = CATEGORIES.map((category) => category.id);
    expect(ids).toEqual(['packaged-food', 'fashion-apparel', 'home-lifestyle', 'personal-care']);
    for (const id of ids) expect(WAITLIST_CATEGORY_HINTS).toContain(id);
    expect(ids.join(' ')).not.toMatch(/hardware|b2b|wholesale|apps|saas|services/);
    expect(CATEGORIES.find((category) => category.id === 'personal-care')?.availability).toBe('later');
    expect(CATEGORIES.find((category) => category.id === 'home-lifestyle')?.availability).toBe('beta');
  });

  it('uses the same audience-size buckets in analytics, contracts and the form', () => {
    expect([...AUDIENCE_SIZE_BUCKETS]).toEqual(audienceSizeBucketSchema.options);
    expect(AUDIENCE_OPTIONS.map((option) => option.value)).toEqual(audienceSizeBucketSchema.options);
  });
});

describe('every sitemap route has a page', () => {
  it.each(MARKETING_ROUTES.map((route) => route.path))('%s', (path) => {
    const segment = path === '/' ? '' : path;
    const candidates = [join(APP, '(marketing)', segment, 'page.tsx'), join(APP, segment, 'page.tsx')];
    expect(candidates.some((file) => existsSync(file))).toBe(true);
  });
});
