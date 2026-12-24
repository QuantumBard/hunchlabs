import { describe, expect, it } from 'vitest';

import { allowedStaffSignInMethods, devEmailSignInAllowed, isHostedAdmin, parseStaffDomains, serverEnv } from '@/lib/env';
import { parseEmailVerification } from '@/lib/auth/email-verification';
import { evaluateStaffGate, gateRedirect, isStaffEmail, safeNextPath, type StaffGateInput, sessionStartSec } from '@/lib/auth/staff-gate';

import { claims, me, NOW_SEC, STAFF_DOMAINS } from './fixtures';

const TWELVE_HOURS = 12 * 60 * 60;

function gate(overrides: Partial<StaffGateInput> = {}) {
  return evaluateStaffGate({
    claims: claims(),
    nextLevel: 'aal2',
    me: me(['MODERATOR']),
    staffDomains: STAFF_DOMAINS,
    allowedSignInMethods: ['oauth'],
    nowSec: NOW_SEC,
    maxAgeSec: TWELVE_HOURS,
    ...overrides,
  });
}

describe('staff gate (aal2 + platform role before any data loads)', () => {
  it('lets an aal2 staff member with a role through, with the role permissions', () => {
    const result = gate();
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.staff.roles).toEqual(['MODERATOR']);
    expect(result.staff.permissions).toContain('admin.moderation:decide');
    expect(result.staff.sessionStartedAtSec).toBe(NOW_SEC - 3_600);
  });

  it('sends a signed-out visitor to sign-in', () => {
    expect(gate({ claims: null })).toEqual({ kind: 'signed-out' });
  });

  it('refuses e-mails outside STAFF_EMAIL_DOMAINS, and everyone when none are configured', () => {
    expect(gate({ claims: claims({ email: 'alice@gmail.com' }) })).toEqual({ kind: 'forbidden', reason: 'domain' });
    expect(gate({ claims: claims({ email: 'alice@hunchlabs.in.evil.com' }) })).toEqual({ kind: 'forbidden', reason: 'domain' });
    expect(gate({ claims: claims({ email: null }) })).toEqual({ kind: 'forbidden', reason: 'domain' });
    expect(gate({ staffDomains: [] })).toEqual({ kind: 'forbidden', reason: 'domain' });
  });

  it('refuses a session whose primary sign-in method is not allowed (hosted: Google only)', () => {
    const otpSession = claims({ amr: [{ method: 'otp', timestamp: NOW_SEC - 60 }] });
    expect(gate({ claims: otpSession })).toEqual({ kind: 'forbidden', reason: 'sign-in-method' });
    expect(gate({ claims: otpSession, allowedSignInMethods: allowedStaffSignInMethods({ APP_ENV: 'local', ADMIN_DEV_EMAIL_SIGNIN: 'true' }) }).kind).toBe('ok');
  });

  it('ends sessions older than 12 hours (absolute limit) or without amr timestamps', () => {
    const old = claims({ amr: [{ method: 'oauth', timestamp: NOW_SEC - TWELVE_HOURS - 1 }] });
    expect(gate({ claims: old })).toEqual({ kind: 'session-expired' });
    expect(gate({ claims: claims({ amr: [{ method: 'oauth', timestamp: Number.NaN }] }) })).toEqual({ kind: 'session-expired' });
    expect(gate({ claims: claims({ amr: [] }) })).toEqual({ kind: 'forbidden', reason: 'sign-in-method' });
  });

  it('fails closed when /v1/me cannot be read', () => {
    expect(gate({ me: 'error' })).toEqual({ kind: 'api-unavailable' });
    expect(gate({ me: null })).toEqual({ kind: 'api-unavailable' });
  });

  it('activates unprovisioned or unconsented staff before anything else', () => {
    expect(gate({ me: me(['SUPPORT'], { provisioned: false }) })).toEqual({ kind: 'activate', step: 'bootstrap' });
    expect(gate({ me: me(['SUPPORT'], { needsConsent: true }) })).toEqual({ kind: 'activate', step: 'consent' });
  });

  it('refuses staff-domain users without an active platform role', () => {
    expect(gate({ me: me([]) })).toEqual({ kind: 'forbidden', reason: 'no-role' });
  });

  it('forces TOTP: enrol when no factor exists, challenge when one does (aal1 never gets data)', () => {
    expect(gate({ claims: claims({ aal: 'aal1' }), nextLevel: 'aal1' })).toEqual({ kind: 'mfa', step: 'enrol' });
    expect(gate({ claims: claims({ aal: 'aal1' }), nextLevel: null })).toEqual({ kind: 'mfa', step: 'enrol' });
    expect(gate({ claims: claims({ aal: 'aal1' }), nextLevel: 'aal2' })).toEqual({ kind: 'mfa', step: 'challenge' });
  });

  it('checks the domain before the API and the role before MFA', () => {
    expect(gate({ claims: claims({ email: 'x@gmail.com', aal: 'aal1' }), me: 'error' })).toEqual({ kind: 'forbidden', reason: 'domain' });
    expect(gate({ claims: claims({ aal: 'aal1' }), me: me([]) })).toEqual({ kind: 'forbidden', reason: 'no-role' });
  });

  it('takes the oldest amr entry as the session start', () => {
    expect(sessionStartSec([{ method: 'totp', timestamp: 30 }, { method: 'oauth', timestamp: 10 }])).toBe(10);
    expect(sessionStartSec([])).toBeNull();
    expect(isStaffEmail('Alice@HunchLabs.in', STAFF_DOMAINS)).toBe(true);
  });
});

describe('gate redirects and next paths', () => {
  it('maps every non-ok result to its page', () => {
    expect(gateRedirect({ kind: 'signed-out' }, '/payouts/1')).toBe('/sign-in?next=%2Fpayouts%2F1');
    expect(gateRedirect({ kind: 'forbidden', reason: 'no-role' }, '/')).toBe('/auth/sign-out?reason=no-role');
    expect(gateRedirect({ kind: 'forbidden', reason: 'sign-in-method' }, '/')).toBe('/auth/sign-out?reason=sign-in-method');
    expect(gateRedirect({ kind: 'session-expired' }, '/')).toBe('/auth/sign-out?reason=expired');
    expect(gateRedirect({ kind: 'mfa', step: 'enrol' }, '/staff')).toBe('/mfa?next=%2Fstaff');
    expect(gateRedirect({ kind: 'activate', step: 'consent' }, '/')).toBe('/activate?next=%2F');
    expect(gateRedirect({ kind: 'api-unavailable' }, '/risk')).toBe('/unavailable?next=%2Frisk');
  });

  it('keeps next paths same-origin and away from the gate pages', () => {
    expect(safeNextPath('/users/abc?tab=history')).toBe('/users/abc?tab=history');
    for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/mfa', '/auth/callback', '/sign-in', '/x\nSet-Cookie:a', '', null, undefined]) {
      expect(safeNextPath(bad)).toBe('/');
    }
  });
});

describe('hosted configuration rejects dev e-mail OTP sign-in', () => {
  const flag = { ADMIN_DEV_EMAIL_SIGNIN: 'true' };

  it('allows it only against the local stack with the server-side flag', () => {
    expect(devEmailSignInAllowed({ ...flag, APP_ENV: 'local', NODE_ENV: 'development' })).toBe(true);
    expect(devEmailSignInAllowed({ ...flag, NODE_ENV: 'development' })).toBe(true);
    expect(devEmailSignInAllowed({ APP_ENV: 'local', NODE_ENV: 'development' })).toBe(false);
    expect(devEmailSignInAllowed({ APP_ENV: 'local', ADMIN_DEV_EMAIL_SIGNIN: '1' })).toBe(false);
  });

  it.each([
    ['APP_ENV=production', { APP_ENV: 'production', NODE_ENV: 'production' }],
    ['APP_ENV=staging', { APP_ENV: 'staging', NODE_ENV: 'production' }],
    ['APP_ENV=preview', { APP_ENV: 'preview', NODE_ENV: 'production' }],
    ['NEXT_PUBLIC_APP_ENV=staging (App Hosting)', { NEXT_PUBLIC_APP_ENV: 'staging', NODE_ENV: 'production' }],
    ['NODE_ENV=production, APP_ENV unset', { NODE_ENV: 'production' }],
    ['NODE_ENV unknown, APP_ENV unset', { NODE_ENV: 'prod' }],
    ['NODE_ENV unset, APP_ENV unset', {}],
  ])('refuses it with %s even when the flag is on', (_label, source) => {
    const env = { ...flag, ...source };
    expect(isHostedAdmin(env)).toBe(true);
    expect(devEmailSignInAllowed(env)).toBe(false);
    expect(allowedStaffSignInMethods(env)).toEqual(['oauth']);
    expect(serverEnv(env).secureCookies).toBe(true);
  });

  it('a hosted gate refuses an OTP session outright', () => {
    const hosted = { ...flag, APP_ENV: 'production', NODE_ENV: 'production' };
    const result = gate({ claims: claims({ amr: [{ method: 'otp', timestamp: NOW_SEC - 10 }] }), allowedSignInMethods: allowedStaffSignInMethods(hosted) });
    expect(result).toEqual({ kind: 'forbidden', reason: 'sign-in-method' });
  });
});

describe('admin server env', () => {
  it('parses staff domains and session limits with safe defaults', () => {
    expect(parseStaffDomains(' HunchLabs.in, @ops.hunchlabs.in ,,')).toEqual(['hunchlabs.in', 'ops.hunchlabs.in']);
    const env = serverEnv({ STAFF_EMAIL_DOMAINS: 'hunchlabs.in', APP_ENV: 'local', NODE_ENV: 'development' });
    expect(env.staffSessionMaxAgeSec).toBe(TWELVE_HOURS);
    expect(env.staffSessionIdleSec).toBe(3_600);
    expect(env.workspaceDomain).toBe('hunchlabs.in');
    expect(env.secureCookies).toBe(false);
    expect(serverEnv({ STAFF_SESSION_IDLE_SEC: '-5', APP_ENV: 'local' }).staffSessionIdleSec).toBe(3_600);
  });
});

describe('dev e-mail verification input', () => {
  it('accepts a code, a confirmation link or a bare token hash, nothing else', () => {
    expect(parseEmailVerification(' 123456 ')).toEqual({ token: '123456' });
    expect(parseEmailVerification('http://127.0.0.1:55321/auth/v1/verify?token=ABCDEF0123456789abcdef0123456789&type=signup')).toEqual({ tokenHash: 'abcdef0123456789abcdef0123456789' });
    expect(parseEmailVerification('abcdef0123456789abcdef0123456789')).toEqual({ tokenHash: 'abcdef0123456789abcdef0123456789' });
    for (const bad of ['', '12345', 'abc', 'http://x/verify?token=../../', 'http://x/verify', 'not a url ?token=abc', 'g'.repeat(40)]) expect(parseEmailVerification(bad)).toBeNull();
  });
});
