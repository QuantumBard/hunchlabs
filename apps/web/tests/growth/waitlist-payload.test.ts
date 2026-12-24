import { joinWaitlistSchema } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_WAITLIST_FORM,
  type WaitlistFormState,
  buildWaitlistPayload,
  plannedMonthOptions,
  referrerFromParam,
} from '@/app/waitlist/_lib/waitlist-payload';

const context = { noticeVersion: 'privacy-2026-12', turnstileToken: 'tok' };
const seller = (overrides: Partial<WaitlistFormState> = {}): WaitlistFormState => ({
  ...EMPTY_WAITLIST_FORM,
  role: 'SELLER',
  name: ' Asha ',
  brand: 'Millet Kitchen',
  categories: ['packaged-food'],
  city: 'Pune',
  instagramHandle: '@millet.kitchen',
  audienceSizeBucket: '10k-50k',
  plannedMonth: '2027-02',
  phone: '98765 43210',
  whatsappUpdates: true,
  privacyAccepted: true,
  source: 'instagram',
  ...overrides,
});

describe('waitlist payload (Plan 03 §7.3)', () => {
  it('builds a seller request the API schema accepts', () => {
    const result = buildWaitlistPayload(seller(), {
      ...context,
      anonymousId: '0b6f6f3e-6f2b-4c55-9a0e-3f1f6a1d2c3b',
      attribution: { lastTouch: { refType: 'seller_share', channel: 'whatsapp' } },
      referrerCode: 'W0ABC',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(joinWaitlistSchema.safeParse(result.payload).success).toBe(true);
    expect(result.payload).toMatchObject({
      role: 'SELLER',
      name: 'Asha',
      phone: '+919876543210',
      instagramHandle: 'millet.kitchen',
      categoryHint: 'packaged-food',
      consentChannels: { whatsapp: true },
      referrerCode: 'W0ABC',
      attribution: { lastTouch: { refType: 'seller_share', channel: 'whatsapp' }, selfReportedSource: 'instagram' },
      noticeVersion: 'privacy-2026-12',
    });
    expect(result.payload).not.toHaveProperty('email');
    expect(result.payload).not.toHaveProperty('website');
    expect(result.payload.consentChannels).not.toHaveProperty('email');
  });

  it('requires the §7.3 seller basics, a contact and the privacy acknowledgement', () => {
    const result = buildWaitlistPayload({ ...EMPTY_WAITLIST_FORM, role: 'SELLER' }, context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(['brand', 'categories', 'city', 'email', 'name', 'privacyAccepted']);
  });

  it('ties each opt-in to its contact and rejects non-Indian mobile numbers', () => {
    const noPhone = buildWaitlistPayload(seller({ phone: '', email: 'asha@example.in', whatsappUpdates: true }), context);
    expect(noPhone.ok ? null : noPhone.errors.whatsappUpdates).toMatch(/WhatsApp number/);
    const noEmail = buildWaitlistPayload(seller({ emailUpdates: true }), context);
    expect(noEmail.ok ? null : noEmail.errors.emailUpdates).toMatch(/email address/);
    const landline = buildWaitlistPayload(seller({ phone: '020 2612 3456' }), context);
    expect(landline.ok ? null : landline.errors.phone).toMatch(/10-digit/);
    const badEmail = buildWaitlistPayload(seller({ email: 'not-an-email' }), context);
    expect(badEmail.ok ? null : badEmail.errors.email).toBeDefined();
  });

  it('builds buyer alerts with several categories and at least one channel', () => {
    const buyer: WaitlistFormState = {
      ...EMPTY_WAITLIST_FORM,
      role: 'BUYER',
      brand: 'ignored',
      audienceSizeBucket: 'gt_250k',
      instagramHandle: 'ignored',
      categories: ['packaged-food', 'home-lifestyle'],
      email: 'Buyer@Example.in',
      emailUpdates: true,
      privacyAccepted: true,
    };
    const result = buildWaitlistPayload(buyer, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toMatchObject({ role: 'BUYER', email: 'buyer@example.in', categoryHint: 'packaged-food,home-lifestyle', consentChannels: { email: true } });
    expect(result.payload).not.toHaveProperty('brand');
    expect(result.payload).not.toHaveProperty('audienceSizeBucket');
    expect(result.payload).not.toHaveProperty('instagramHandle');

    const silent = buildWaitlistPayload({ ...buyer, emailUpdates: false }, context);
    expect(silent.ok ? null : silent.errors.emailUpdates).toMatch(/at least one way/);
  });

  it('passes a filled honeypot through so the API rejects it', () => {
    const result = buildWaitlistPayload(seller({ website: 'spam.example' }), context);
    expect(result.ok).toBe(false);
  });

  it('accepts only well-formed referral codes from the URL', () => {
    expect(referrerFromParam('k7q2m9xr')).toBe('K7Q2M9XR');
    expect(referrerFromParam(` W${'0'.repeat(26)} `)).toBe(`W${'0'.repeat(26)}`);
    for (const value of [null, '', 'abc', 'has space', 'a@b.in', 'x'.repeat(33)]) expect(referrerFromParam(value)).toBeUndefined();
  });

  it('offers the next 12 planned months in the API format', () => {
    const options = plannedMonthOptions(new Date('2026-12-24T10:00:00Z'));
    expect(options).toHaveLength(12);
    expect(options[0]).toEqual({ value: '2026-12', label: 'Dec 2026' });
    expect(options[11]).toEqual({ value: '2027-11', label: 'Nov 2027' });
    expect(options.every((option) => /^\d{4}-(0[1-9]|1[0-2])$/.test(option.value))).toBe(true);
  });
});
