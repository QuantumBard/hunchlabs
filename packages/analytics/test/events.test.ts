import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_EVENT_NAMES,
  ANALYTICS_EVENTS,
  type AnalyticsEvent,
  FORBIDDEN_KEY_SEGMENTS,
  RENAMED_EVENTS,
  isForbiddenKey,
  isValidEvent,
  validateEvent,
} from '../src/index.js';

const uuid = '0b7f3f4e-8d7c-4c1e-9a55-1f2e3d4c5b6a';

describe('event taxonomy', () => {
  it('names follow domain.action_in_snake_case', () => {
    for (const name of ANALYTICS_EVENT_NAMES) expect(name).toMatch(/^[a-z]+(_[a-z]+)*\.[a-z]+(_[a-z]+)*$/);
  });

  it('declares no property whose name could carry PII', () => {
    for (const [name, spec] of Object.entries(ANALYTICS_EVENTS)) {
      for (const key of Object.keys(spec)) {
        expect(isForbiddenKey(key), `${name}.${key}`).toBe(false);
        expect(key, `${name}.${key} is camelCase`).toMatch(/^[a-z][A-Za-z0-9]*$/);
      }
    }
  });

  it('only declares ids, tokens, enums, bounded integers, booleans and token lists', () => {
    const kinds = new Set(
      Object.values(ANALYTICS_EVENTS).flatMap((spec) => Object.values(spec).map((prop) => (prop as { kind: string }).kind)),
    );
    expect([...kinds].sort()).toEqual(['bool', 'enum', 'id', 'int', 'intEnum', 'token', 'tokens'].filter((k) => kinds.has(k)).sort());
    expect(kinds.has('text' as never)).toBe(false);
  });

  it('maps every research-era name to a current event', () => {
    for (const next of Object.values(RENAMED_EVENTS)) expect(ANALYTICS_EVENT_NAMES).toContain(next);
    for (const old of Object.keys(RENAMED_EVENTS)) expect(ANALYTICS_EVENT_NAMES).not.toContain(old);
  });

  it('covers the Plan 03 §9.2 and Plan 01 §15.4 events', () => {
    for (const name of [
      'page.viewed',
      'waitlist.joined',
      'waitlist.invited',
      'auth.signup_started',
      'auth.signup_completed',
      'consent.granted',
      'consent.withdrawn',
      'organisation.created',
      'batch.share_link_copied',
      'batch.goal_met',
      'batch.goal_missed',
      'preorder.checkout_succeeded',
      'preorder.completed',
      'referral.code_shared',
      'referral.attributed',
      'referral.reward_granted',
      'message.sent',
      'experiment.exposed',
    ]) {
      expect(ANALYTICS_EVENT_NAMES).toContain(name);
    }
  });
});

describe('validateEvent', () => {
  const valid: AnalyticsEvent[] = [
    { name: 'page.viewed', properties: { pageType: 'home' } },
    { name: 'page.viewed', properties: { pageType: 'guide', pageId: 'how-it-works' } },
    { name: 'waitlist.joined', properties: { role: 'seller', categoryHint: 'packaged-food', audienceSizeBucket: '1k-10k', hasReferralCode: false } },
    { name: 'batch.milestone_reached', properties: { batchId: uuid, milestonePct: 75, daysSinceLaunch: 6 } },
    { name: 'organisation.verified', properties: { organisationId: uuid, badges: ['FSSAI_VERIFIED', 'GST_VERIFIED'] } },
    { name: 'payout.released', properties: { batchId: uuid, tranche: 'advance', amountBucket: '25k-1L' } },
    { name: 'experiment.exposed', properties: { flag: 'pricing_variant', variant: 'control' } },
  ];

  it.each(valid.map((event) => [event.name, event] as const))('accepts %s', (_name, event) => {
    expect(validateEvent(event)).toEqual([]);
    expect(isValidEvent(event)).toBe(true);
  });

  it('rejects unknown names, undeclared and missing properties and bad values', () => {
    expect(validateEvent({ name: 'campaign.launched', properties: {} })[0]?.reason).toBe('unknown event name');
    expect(validateEvent({ name: 'page.viewed', properties: { pageType: 'home', email: 'a@b.co' } }).map((v) => v.reason)).toContain(
      'undeclared property',
    );
    expect(validateEvent({ name: 'waitlist.joined', properties: { role: 'seller' } }).map((v) => v.path)).toContain(
      'properties.hasReferralCode',
    );
    expect(validateEvent({ name: 'page.viewed', properties: { pageType: 'landing' } })).toHaveLength(1);
    expect(validateEvent({ name: 'batch.milestone_reached', properties: { batchId: uuid, milestonePct: 60, daysSinceLaunch: 1 } })).toHaveLength(1);
    expect(validateEvent({ name: 'batch.extended', properties: { batchId: uuid, extraDays: 1.5 } })).toHaveLength(1);
  });

  it('rejects free text and PII smuggled into id or token properties', () => {
    for (const pageId of ['priya@example.com', '9876543210', 'Hello there friend', 'x'.repeat(65), '560001', 'ABCDE1234F']) {
      expect(validateEvent({ name: 'page.viewed', properties: { pageType: 'guide', pageId } }).length, pageId).toBeGreaterThan(0);
    }
  });
});

describe('forbidden keys', () => {
  it.each([
    'email',
    'buyerEmail',
    'phone',
    'phoneNumber',
    'mobile',
    'name',
    'contactName',
    'address',
    'shippingAddress',
    'pincode',
    'gstin',
    'pan',
    'panNumber',
    'fssai',
    'aadhaar',
    'ip',
    'clientIp',
    'userAgent',
    'note',
    'message',
    'freeText',
  ])('rejects %s', (key) => {
    expect(isForbiddenKey(key)).toBe(true);
  });

  it.each(['recipientsBucket', 'companyId', 'templateKey', 'noticeVersion', 'pageType', 'shipping', 'appVersion', 'anonymousId'])(
    'allows %s',
    (key) => {
      expect(isForbiddenKey(key)).toBe(false);
    },
  );

  it('keeps the segment list lower-case', () => {
    for (const word of FORBIDDEN_KEY_SEGMENTS) expect(word).toBe(word.toLowerCase());
  });
});
