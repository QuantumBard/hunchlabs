import { adminCreateInviteCodesSchema, adminInviteWaitlistCohortSchema } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { buildDecisionBody, integerError, validateDecision } from '@/lib/decisions/rules';
import { inviteCodeDisableSpec, inviteCodesCreateSpec, waitlistInviteCohortSpec } from '@/lib/decisions/specs';
import { inviteCodeState } from '@/lib/growth';

import { ids, viewer } from './fixtures';

const REASON = 'Bangalore incubator cohort, January intake';
const NOW = new Date('2026-12-24T10:00:00.000Z');

describe('integer fields', () => {
  it('accepts whole numbers within bounds only', () => {
    expect(integerError('12', { min: 1, max: 200 })).toBeNull();
    for (const bad of ['1.5', '-1', '1e3', 'abc', '1,000']) expect(integerError(bad, {})).toMatch(/whole number/);
    expect(integerError('0', { min: 1 })).toMatch(/At least 1/);
    expect(integerError('201', { max: 200 })).toMatch(/At most 200/);
  });
});

describe('pilot invitations', () => {
  it('invite-code creation sends numbers and passes the contract; the reason stays in the console', () => {
    const spec = inviteCodesCreateSpec(viewer(ids.alice, ['MODERATOR']));
    expect(spec.disabledReason).toBeNull();
    const values = { reason: REASON, role: 'SELLER', cohort: 'blr-incubator-jan', count: '5', maxUses: '1', expiresInDays: '14' };
    expect(validateDecision(spec, values)).toEqual({});
    const body = buildDecisionBody(spec, values);
    expect(body).toEqual({ role: 'SELLER', cohort: 'blr-incubator-jan', count: 5, maxUses: 1, expiresInDays: 14 });
    expect(adminCreateInviteCodesSchema.safeParse(body).success).toBe(true);
    expect(validateDecision(spec, { ...values, count: '500' })).toHaveProperty('count');
  });

  it('waitlist cohort invitations pass the contract', () => {
    const spec = waitlistInviteCohortSpec(viewer(ids.alice, ['SUPER_ADMIN']));
    const body = buildDecisionBody(spec, { reason: REASON, role: 'SELLER', cohort: 'waitlist-wave-1', limit: '10', expiresInDays: '14' });
    expect(adminInviteWaitlistCohortSchema.safeParse(body).success).toBe(true);
  });

  it('only staff who manage sellers can create, invite or disable', () => {
    const finance = viewer(ids.bob, ['FINANCE']);
    expect(inviteCodesCreateSpec(finance).disabledReason).toMatch(/cannot manage pilot invitations/);
    expect(waitlistInviteCohortSpec(finance).disabledReason).toMatch(/cannot manage pilot invitations/);
    const code = { id: ids.request, code: 'HL-KCZS4-SJSBA', disabledAt: null };
    expect(inviteCodeDisableSpec(code, finance).disabledReason).toMatch(/cannot manage pilot invitations/);
    expect(inviteCodeDisableSpec(code, viewer(ids.alice, ['MODERATOR'])).disabledReason).toBeNull();
    expect(inviteCodeDisableSpec({ ...code, disabledAt: NOW.toISOString() }, viewer(ids.alice, ['MODERATOR'])).disabledReason).toMatch(/already disabled/);
  });

  it('shows disabled before expired before used up', () => {
    const code = { disabledAt: null, expiresAt: '2027-01-07T00:00:00.000Z', uses: 0, maxUses: 1 };
    expect(inviteCodeState(code, NOW).text).toBe('Active');
    expect(inviteCodeState({ ...code, uses: 1 }, NOW).text).toBe('Used up');
    expect(inviteCodeState({ ...code, uses: 1, expiresAt: '2026-12-01T00:00:00.000Z' }, NOW).text).toBe('Expired');
    expect(inviteCodeState({ ...code, disabledAt: '2026-12-20T00:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z' }, NOW).text).toBe('Disabled');
  });
});
