import { describe, expect, it } from 'vitest';

import {
  API_ERROR_CODES,
  attributionSchema,
  bootstrapMeSchema,
  createInvitationSchema,
  IDENTITY_EVENT_TYPES,
  indianMobileE164Schema,
  legacyOrganisationRoleSchema,
  normaliseIndianMobile,
  OUTBOX_EVENT_PAYLOAD_SCHEMAS,
  OUTBOX_EVENT_TYPES,
  nonNegativeMoneyMinorSchema,
  organisationRoleSchema,
  parseOutboxEventPayload,
  recordConsentSchema,
  updateMeSchema,
} from '../src/index.js';

const validBootstrap = { termsVersion: 'tos-2026-12', privacyVersion: 'privacy-2026-12', ageConfirmed: true };

describe('identity contracts', () => {
  it('uses the Plan 01 §5.4 org roles and keeps the research roles only under legacy names', () => {
    expect(organisationRoleSchema.options).toEqual(['OWNER', 'ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER']);
    expect(legacyOrganisationRoleSchema.options).toContain('RESEARCHER');
  });

  it('bootstrap requires the 18+ declaration and rejects unknown keys', () => {
    expect(bootstrapMeSchema.parse(validBootstrap).surface).toBe('signup_form');
    expect(bootstrapMeSchema.safeParse({ ...validBootstrap, ageConfirmed: false }).success).toBe(false);
    expect(bootstrapMeSchema.safeParse({ termsVersion: 'x', privacyVersion: 'y' }).success).toBe(false);
    expect(bootstrapMeSchema.safeParse({ ...validBootstrap, isAdmin: true }).success).toBe(false);
  });

  it('bootstrap attribution is allow-listed and capped at 1 KB', () => {
    expect(
      bootstrapMeSchema.safeParse({
        ...validBootstrap,
        attribution: { firstTouch: { utmSource: 'instagram', refType: 'seller_share' } },
      }).success,
    ).toBe(true);
    expect(attributionSchema.safeParse({ firstTouch: { email: 'a@b.c' } }).success).toBe(false);
    const huge = { firstTouch: { landingPath: `/${'x'.repeat(1100)}` } };
    expect(attributionSchema.safeParse(huge).success).toBe(false);
  });

  it('PATCH /me needs at least one field', () => {
    expect(updateMeSchema.safeParse({}).success).toBe(false);
    expect(updateMeSchema.safeParse({ name: 'Ravi' }).success).toBe(true);
  });

  it('consent writes are strict and use the known purposes', () => {
    expect(
      recordConsentSchema.parse({ purpose: 'hunchlabs_marketing', channel: 'email', action: 'GRANTED', noticeVersion: 'v1' })
        .surface,
    ).toBe('account_privacy');
    expect(recordConsentSchema.safeParse({ purpose: 'sell_my_data', action: 'GRANTED', noticeVersion: 'v1' }).success).toBe(
      false,
    );
  });

  it('nobody can be invited as OWNER', () => {
    expect(createInvitationSchema.safeParse({ email: 'a@example.com', role: 'OWNER' }).success).toBe(false);
    expect(createInvitationSchema.parse({ email: ' A@Example.com ', role: 'MANAGER' }).email).toBe('a@example.com');
  });
});

describe('primitives', () => {
  it('normalises Indian mobiles and rejects landlines', () => {
    expect(normaliseIndianMobile('98765 43210')).toBe('+919876543210');
    expect(normaliseIndianMobile('+91-98765-43210')).toBe('+919876543210');
    expect(normaliseIndianMobile('022 2345 6789')).toBeNull();
    expect(indianMobileE164Schema.safeParse('+915876543210').success).toBe(false);
  });

  it('nonNegativeMoneyMinorSchema accepts 0 and rejects negatives and fractions', () => {
    expect(nonNegativeMoneyMinorSchema.safeParse(0).success).toBe(true);
    expect(nonNegativeMoneyMinorSchema.safeParse(-1).success).toBe(false);
    expect(nonNegativeMoneyMinorSchema.safeParse(1.5).success).toBe(false);
  });

  it('error codes are unique', () => {
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length);
  });
});

describe('outbox event registry', () => {
  it('has a payload schema for every event type and no duplicates', () => {
    expect(new Set(OUTBOX_EVENT_TYPES).size).toBe(OUTBOX_EVENT_TYPES.length);
    for (const type of OUTBOX_EVENT_TYPES) {
      expect(OUTBOX_EVENT_PAYLOAD_SCHEMAS[type], type).toBeDefined();
    }
    expect(OUTBOX_EVENT_TYPES).toEqual(expect.arrayContaining([...IDENTITY_EVENT_TYPES]));
  });

  it('identity payloads reject PII-looking extra keys', () => {
    const userId = '00000000-0000-4000-8000-000000000003';
    expect(parseOutboxEventPayload('user.intent_set', { userId, primaryIntent: 'SELLER' })).toEqual({
      userId,
      primaryIntent: 'SELLER',
    });
    expect(() => parseOutboxEventPayload('user.intent_set', { userId, primaryIntent: 'SELLER', email: 'x@y.z' })).toThrow();
  });
});
