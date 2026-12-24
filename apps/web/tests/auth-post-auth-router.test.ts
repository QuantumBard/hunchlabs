import { describe, expect, it } from 'vitest';
import type { MeDto, MeMembershipDto } from '@hunchlabs/contracts';
import {
  continueHref,
  parseIntent,
  resolvePostAuthRoute,
  safeRedirectPath,
  signInHref,
  withQuery,
  type PostAuthInput,
} from '@/lib/session/post-auth-router';

const USER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

function membership(slug: string, role: MeMembershipDto['role'] = 'OWNER'): MeMembershipDto {
  return {
    membershipId: '3f1c2a4e-0b7d-4c8e-9a6f-1d2e3f4a5b6c',
    organisationId: '9b2d4f6a-8c0e-4a1b-b3d5-e7f9a1c3e5d7',
    organisationSlug: slug,
    organisationName: `Org ${slug}`,
    role,
    permissions: [],
  };
}

function makeMe(overrides: Partial<MeDto> = {}, user: Partial<NonNullable<MeDto['user']>> = {}): MeDto {
  return {
    provisioned: true,
    needsConsent: false,
    auth: { userId: USER_ID, email: 'asha@example.in', phone: '919876543210' },
    user: {
      id: USER_ID,
      name: 'Asha',
      email: 'asha@example.in',
      emailVerified: true,
      phone: '+919876543210',
      phoneVerified: true,
      locale: 'en-IN',
      status: 'ACTIVE',
      primaryIntent: 'BUYER',
      ageConfirmed: true,
      sellerAccessGranted: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      ...user,
    },
    session: { sessionId: 's1', aal: 'aal1', mfaVerified: false, mfaEnrolled: false },
    memberships: [],
    platform: { roles: [], permissions: [] },
    requiredConsents: [
      { purpose: 'terms_of_service', currentVersion: '2026-01', acceptedVersion: '2026-01' },
      { purpose: 'privacy_notice', currentVersion: '2026-01', acceptedVersion: '2026-01' },
    ],
    ...overrides,
  };
}

function route(input: Partial<PostAuthInput>) {
  return resolvePostAuthRoute({ signedIn: true, me: makeMe(), ...input });
}

function target(input: Partial<PostAuthInput>): string {
  const decision = route(input);
  if (decision.kind !== 'redirect') throw new Error(`expected redirect, got ${decision.kind}`);
  return decision.to;
}

describe('safeRedirectPath', () => {
  it('accepts same-origin paths with query and hash', () => {
    expect(safeRedirectPath('/workspace/kora-foods')).toBe('/workspace/kora-foods');
    expect(safeRedirectPath('/b/kora/first-batch?ch=wa#reviews')).toBe('/b/kora/first-batch?ch=wa#reviews');
    expect(safeRedirectPath('/search?q=a%20b')).toBe('/search?q=a%20b');
    expect(safeRedirectPath('/')).toBe('/');
  });

  it('allows /auth/invite but nothing else under /auth', () => {
    expect(safeRedirectPath('/auth/invite?token=abc')).toBe('/auth/invite?token=abc');
    expect(safeRedirectPath('/auth')).toBeNull();
    expect(safeRedirectPath('/auth/signin')).toBeNull();
    expect(safeRedirectPath('/auth/continue?redirect=%2F')).toBeNull();
    expect(safeRedirectPath('/AUTH/Verify')).toBeNull();
    expect(safeRedirectPath('/auth/invite/../signin')).toBeNull();
    expect(safeRedirectPath('/%61uth/signin')).toBeNull();
  });

  it.each([
    ['missing', null],
    ['undefined', undefined],
    ['empty', ''],
    ['absolute URL', 'https://evil.example/'],
    ['protocol-relative', '//evil.example'],
    ['backslash host', '/\\evil.example'],
    ['inner backslash', '/foo\\bar'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['relative path', 'workspace'],
    ['embedded scheme', '/redirect?to=https://evil.example'],
    ['encoded protocol-relative', '/%2F%2Fevil.example'],
    ['encoded backslash', '/%5Cevil.example'],
    ['encoded newline', '/foo%0Abar'],
    ['raw space', '/foo bar'],
    ['tab', '/foo\tbar'],
    ['DEL character', `/foo${String.fromCharCode(0x7f)}`],
    ['line separator', `/foo${String.fromCharCode(0x2028)}`],
    ['malformed encoding', '/foo%E0%A4%A'],
    ['dot segments', '/workspace/../admin'],
    ['too long', `/${'a'.repeat(512)}`],
  ])('rejects %s', (_label, value) => {
    expect(safeRedirectPath(value)).toBeNull();
  });

  it('accepts exactly 512 characters', () => {
    const value = `/${'a'.repeat(511)}`;
    expect(safeRedirectPath(value)).toBe(value);
  });
});

describe('href helpers', () => {
  it('parses intents case-insensitively', () => {
    expect(parseIntent('seller')).toBe('SELLER');
    expect(parseIntent(' BUYER ')).toBe('BUYER');
    expect(parseIntent('admin')).toBeNull();
    expect(parseIntent(null)).toBeNull();
  });

  it('drops unsafe redirects and empty values', () => {
    expect(signInHref({ redirect: 'https://evil.example', intent: 'SELLER' })).toBe('/auth/signin?intent=seller');
    expect(continueHref({ redirect: '/orders/1' })).toBe('/auth/continue?redirect=%2Forders%2F1');
    expect(withQuery('/x', { a: '', b: null, c: undefined })).toBe('/x');
  });
});

describe('resolvePostAuthRoute', () => {
  it('sends signed-out visitors to sign-in, keeping a safe redirect', () => {
    expect(resolvePostAuthRoute({ signedIn: false, me: null, redirect: '/orders' })).toEqual({
      kind: 'redirect',
      to: '/auth/signin?redirect=%2Forders',
      reason: 'signed_out',
    });
    expect(resolvePostAuthRoute({ signedIn: false, me: null, redirect: '//evil.example' })).toMatchObject({
      to: '/auth/signin',
    });
  });

  it('shows an error state (not a redirect loop) when /v1/me is unreachable', () => {
    expect(route({ me: null, meFailure: 'unreachable', redirect: '/orders', intent: 'seller' })).toEqual({
      kind: 'error',
      failure: 'unreachable',
      retryHref: '/auth/continue?redirect=%2Forders&intent=seller',
    });
    expect(route({ me: null })).toMatchObject({ kind: 'error', failure: 'unreachable' });
    expect(route({ me: makeMe(), meFailure: 'account_suspended' })).toMatchObject({
      kind: 'error',
      failure: 'account_suspended',
    });
  });

  it('routes unprovisioned or out-of-date consent to the consent step, carrying redirect and intent', () => {
    expect(target({ me: makeMe({ provisioned: false, user: null }), redirect: '/b/kora', intent: 'SELLER' })).toBe(
      '/onboarding/consent?redirect=%2Fb%2Fkora&intent=seller',
    );
    expect(target({ me: makeMe({ needsConsent: true }) })).toBe('/onboarding/consent');
  });

  it('consent comes before a pending invite', () => {
    expect(target({ me: makeMe({ needsConsent: true }), inviteToken: 'x'.repeat(40) })).toBe('/onboarding/consent');
  });

  it('a pending invite comes before the redirect', () => {
    const token = 'a'.repeat(43);
    expect(target({ inviteToken: token, redirect: '/orders' })).toBe(`/auth/invite?token=${token}`);
  });

  it('follows a safe redirect, ignoring an unsafe one', () => {
    expect(target({ redirect: '/checkout/abc' })).toBe('/checkout/abc');
    expect(target({ redirect: '/auth/signin' })).toBe('/');
    expect(target({ redirect: 'https://evil.example' })).toBe('/');
  });

  it('asks for an intent when there is none', () => {
    expect(target({ me: makeMe({}, { primaryIntent: null }) })).toBe('/onboarding');
  });

  it('sends a seller without a workspace to contact verification, then to workspace creation', () => {
    expect(target({ me: makeMe({}, { primaryIntent: 'SELLER', emailVerified: false }) })).toBe(
      '/onboarding?step=verify&intent=SELLER',
    );
    expect(target({ me: makeMe({}, { primaryIntent: 'BUYER', phoneVerified: false }), intent: 'seller' })).toBe(
      '/onboarding?step=verify&intent=SELLER',
    );
    expect(target({ me: makeMe({}, { primaryIntent: 'SELLER' }) })).toBe('/workspace/new?intent=seller');
  });

  it('prefers the last workspace when it is still a membership', () => {
    const me = makeMe({ memberships: [membership('alpha'), membership('beta', 'VIEWER')] }, { primaryIntent: 'BUYER' });
    expect(target({ me, lastOrgSlug: 'beta' })).toBe('/workspace/beta');
    expect(target({ me, lastOrgSlug: 'gone' })).toBe('/');
  });

  it('sends sellers to their first workspace and buyers home', () => {
    const memberships = [membership('alpha'), membership('beta')];
    expect(target({ me: makeMe({ memberships }, { primaryIntent: 'SELLER' }) })).toBe('/workspace/alpha');
    expect(target({ me: makeMe({ memberships }, { primaryIntent: 'BUYER' }) })).toBe('/');
    expect(target({ me: makeMe() })).toBe('/');
  });

  it('never sends anyone back to /auth/continue', () => {
    const cases: Array<Partial<PostAuthInput>> = [
      {},
      { redirect: '/auth/continue' },
      { me: makeMe({}, { primaryIntent: null }) },
      { me: makeMe({ needsConsent: true }), redirect: '/auth/continue' },
      { me: makeMe({ memberships: [membership('a')] }, { primaryIntent: 'SELLER' }), lastOrgSlug: 'zzz' },
    ];
    for (const input of cases) {
      const decision = route(input);
      if (decision.kind === 'redirect') expect(decision.to.startsWith('/auth/continue')).toBe(false);
    }
  });
});
