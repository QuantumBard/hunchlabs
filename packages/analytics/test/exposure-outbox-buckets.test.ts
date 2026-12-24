import { describe, expect, it } from 'vitest';

import {
  MemoryExposureStore,
  MemoryTransport,
  OUTBOX_TO_ANALYTICS_EVENT,
  amountBucket,
  countBucket,
  createExposureLogger,
  createServerTracker,
  daysBucket,
  daysLateBucket,
  hoursBucket,
  mapOutboxEvent,
  pctBucket,
  shareBucket,
  unitsBucket,
  validateEvent,
  ANALYTICS_EVENT_NAMES,
} from '../src/index.js';

const userId = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const anonymousId = '0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a';

describe('exposure logging', () => {
  it('logs experiment.exposed once per subject, flag and day', async () => {
    const transport = new MemoryTransport();
    const tracker = createServerTracker({ transport });
    let now = new Date('2026-12-24T08:00:00Z');
    let clock = now.getTime();
    const logExposure = createExposureLogger({ tracker, store: new MemoryExposureStore(100, () => clock), now: () => now });

    expect(await logExposure({ flag: 'pricing_variant', variant: 'control', context: { userId } })).toBe(true);
    expect(await logExposure({ flag: 'pricing_variant', variant: 'control', context: { userId } })).toBe(false);
    expect(await logExposure({ flag: 'pricing_variant', variant: 'control', context: { anonymousId } })).toBe(true);
    expect(await logExposure({ flag: 'pricing_variant', variant: 'control', context: {} })).toBe(false);

    now = new Date('2026-12-25T08:00:00Z');
    clock = now.getTime();
    expect(await logExposure({ flag: 'pricing_variant', variant: 'control', context: { userId } })).toBe(true);

    expect(transport.events()).toEqual(['experiment.exposed', 'experiment.exposed', 'experiment.exposed']);
    expect(transport.envelopes[0]?.properties).toEqual({ flag: 'pricing_variant', variant: 'control' });
  });

  it('memory store evicts the oldest entry when full', () => {
    const store = new MemoryExposureStore(2, () => 0);
    expect(store.claim('a', 60)).toBe(true);
    expect(store.claim('b', 60)).toBe(true);
    expect(store.claim('c', 60)).toBe(true);
    expect(store.claim('a', 60)).toBe(true);
    expect(store.claim('c', 60)).toBe(false);
  });
});

describe('outbox mapping', () => {
  it('maps only to known analytics events', () => {
    for (const name of Object.values(OUTBOX_TO_ANALYTICS_EVENT)) expect(ANALYTICS_EVENT_NAMES).toContain(name);
  });

  it('maps payload-only identity events into valid analytics events', () => {
    const cases = [
      mapOutboxEvent('user.registered', {
        userId,
        signupMethod: 'email_otp',
        primaryIntent: 'SELLER',
        anonymousId,
        firstTouch: null,
        lastTouch: null,
        inviteCodeUsed: null,
        referralCode: null,
      }),
      mapOutboxEvent('consent.granted', {
        subjectType: 'WAITLIST_ENTRY',
        subjectId: anonymousId,
        purpose: 'hunchlabs_marketing',
        channel: 'whatsapp',
        action: 'GRANTED',
        noticeVersion: 'privacy-2026-12',
        surface: 'waitlist',
      }),
      mapOutboxEvent('consent.withdrawn', { subjectType: 'USER', subjectId: userId, purpose: 'hunchlabs_marketing', channel: null }),
      mapOutboxEvent('invite_code.redeemed', { inviteCodeId: anonymousId, userId, role: 'SELLER' }),
      mapOutboxEvent('referral.attributed', { referralAttributionId: anonymousId, referralCodeId: anonymousId, refereeUserId: userId, programme: 'buyer_to_buyer' }),
    ];
    for (const mapped of cases) {
      expect(mapped).not.toBeNull();
      expect(validateEvent(mapped!.event)).toEqual([]);
    }
    expect(cases[0]?.event).toEqual({ name: 'auth.signup_completed', properties: { method: 'email', role: 'seller' } });
    expect(cases[0]?.context).toEqual({ userId, anonymousId });
    expect(cases[1]?.context).toEqual({ anonymousId });
    expect(cases[2]?.event.properties).toEqual({ purpose: 'hunchlabs_marketing', channel: 'web' });
    expect(cases[4]?.event.properties).toEqual({ programme: 'buyer_to_buyer', refereeRole: 'buyer' });
  });

  it('returns null for events that need enrichment or malformed payloads', () => {
    expect(mapOutboxEvent('batch.funded', { batchId: userId })).toBeNull();
    expect(mapOutboxEvent('user.registered', { userId })).toBeNull();
    expect(mapOutboxEvent('consent.granted', { subjectId: userId, purpose: 'unknown_purpose' })).toBeNull();
    expect(mapOutboxEvent('something.else', {})).toBeNull();
  });
});

describe('buckets', () => {
  it('buckets amounts in paise', () => {
    expect(amountBucket(499_900n)).toBe('<5k');
    expect(amountBucket(500_000)).toBe('5k-25k');
    expect(amountBucket(2_500_000n)).toBe('25k-1L');
    expect(amountBucket(9_000_000n)).toBe('25k-1L');
    expect(amountBucket(10_000_000n)).toBe('1L-3L');
    expect(amountBucket(30_000_000n)).toBe('>3L');
  });

  it('buckets counts, units, percentages and durations', () => {
    expect([0, 1, 9, 10, 49, 50, 199, 200].map(countBucket)).toEqual(['0', '1-9', '1-9', '10-49', '10-49', '50-199', '50-199', '200+']);
    expect([10, 50, 200, 201, 500, 501].map(unitsBucket)).toEqual(['<50', '50-200', '50-200', '200-500', '200-500', '>500']);
    expect([0, 2_499, 2_500, 7_499, 9_999, 10_000, 12_000].map(pctBucket)).toEqual(['<25', '<25', '25-49', '50-74', '75-99', '100+', '100+']);
    expect([0, 999, 1_000, 2_500, 5_000].map(shareBucket)).toEqual(['0', '<10', '10-24', '25-49', '50+']);
    expect([0.5, 6, 24, 25].map(hoursBucket)).toEqual(['<1', '1-6', '6-24', '>24']);
    expect([2, 7, 15, 16].map(daysBucket)).toEqual(['<3', '3-7', '8-15', '>15']);
    expect([-1, 0, 3, 7, 8].map(daysLateBucket)).toEqual(['on_time', 'on_time', '1-3', '4-7', '>7']);
  });
});
