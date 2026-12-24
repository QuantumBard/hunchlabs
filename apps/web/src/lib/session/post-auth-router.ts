/**
 * Post-auth router (Plan 01 §5.1). Pure: given the session state, `GET /v1/me` and the request's
 * cookies/params, decides where `/auth/continue` sends the user. Never loops: every branch ends
 * on a page that does not bounce back to `/auth/continue` on its own.
 */
import type { MeDto, UserIntent } from '@hunchlabs/contracts';

export const REDIRECT_MAX_LENGTH = 512;

/**
 * Rejects C0/C1 control characters and U+2028/U+2029; `allowSpace` permits a plain space (only
 * for the decoded form, where `?q=a%20b` is harmless). Browsers strip raw tabs and newlines from
 * URLs, so raw input never allows whitespace.
 */
function hasUnsafeChars(value: string, allowSpace: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029) return true;
    if (code === 0x20 && !allowSpace) return true;
  }
  return false;
}
const EMBEDDED_SCHEME = /[a-z][a-z0-9+.-]*:\/\//i;

function pathnameOf(value: string): string {
  return value.split(/[?#]/, 1)[0] ?? '';
}

/**
 * Same-origin path for `?redirect=`/`?next=`, or `null` when unsafe: must start with a single
 * `/`, contain no `//` or `\` tricks, schemes, whitespace or control characters, be at most
 * 512 characters, and not point under `/auth/*` (except `/auth/invite`).
 */
export function safeRedirectPath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw;
  if (value.length === 0 || value.length > REDIRECT_MAX_LENGTH) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  if (value.includes('\\') || hasUnsafeChars(value, false) || EMBEDDED_SCHEME.test(value)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.startsWith('//') || decoded.startsWith('/\\') || decoded.includes('\\')) return null;
  if (hasUnsafeChars(decoded, true) || EMBEDDED_SCHEME.test(decoded)) return null;

  const pathname = pathnameOf(decoded).toLowerCase();
  if (pathname.includes('/../') || pathname.endsWith('/..')) return null;
  const underAuth = pathname === '/auth' || pathname.startsWith('/auth/');
  const isInvite = pathname === '/auth/invite' || pathname.startsWith('/auth/invite/');
  if (underAuth && !isInvite) return null;
  return value;
}

export function parseIntent(raw: string | null | undefined): UserIntent | null {
  const value = raw?.trim().toUpperCase();
  return value === 'BUYER' || value === 'SELLER' ? value : null;
}

/** Builds `path?query`, dropping empty values. */
export function withQuery(path: string, params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

export function signInHref(options: { redirect?: string | null; intent?: string | null; error?: string | null } = {}): string {
  return withQuery('/auth/signin', {
    redirect: safeRedirectPath(options.redirect),
    intent: parseIntent(options.intent)?.toLowerCase(),
    error: options.error,
  });
}

export function continueHref(options: { redirect?: string | null; intent?: string | null } = {}): string {
  return withQuery('/auth/continue', {
    redirect: safeRedirectPath(options.redirect),
    intent: parseIntent(options.intent)?.toLowerCase(),
  });
}

export function workspaceHref(slug: string): string {
  return `/workspace/${encodeURIComponent(slug)}`;
}

/** Why `/v1/me` could not be used. */
export type MeFailure = 'unreachable' | 'session_rejected' | 'account_suspended';

export interface PostAuthInput {
  /** A Supabase session exists (verified claims). */
  signedIn: boolean;
  /** `GET /v1/me`, when it succeeded. */
  me: MeDto | null;
  /** Set when the session exists but `/v1/me` failed. */
  meFailure?: MeFailure | null;
  redirect?: string | null;
  intent?: string | null;
  /** `hl_invite` cookie (already validated). */
  inviteToken?: string | null;
  /** `hl_last_org` cookie (already validated). */
  lastOrgSlug?: string | null;
}

export type PostAuthReason =
  | 'signed_out'
  | 'needs_consent'
  | 'pending_invite'
  | 'redirect'
  | 'choose_intent'
  | 'seller_verify'
  | 'seller_new_workspace'
  | 'last_workspace'
  | 'first_workspace'
  | 'home';

export type PostAuthDecision =
  | { kind: 'redirect'; to: string; reason: PostAuthReason }
  | { kind: 'error'; failure: MeFailure; retryHref: string };

/**
 * Order (Plan 01 §5.1): signed out → sign-in; `/v1/me` failed → error state with retry (no loop);
 * not provisioned or consent missing → consent; pending invite → invite; safe `redirect` → there;
 * no intent → onboarding; seller without workspace → verify contacts or create one; last
 * workspace; seller's first workspace; otherwise home.
 */
export function resolvePostAuthRoute(input: PostAuthInput): PostAuthDecision {
  const redirect = safeRedirectPath(input.redirect);
  const intentParam = parseIntent(input.intent);

  if (!input.signedIn) {
    return {
      kind: 'redirect',
      to: signInHref({ redirect, intent: intentParam }),
      reason: 'signed_out',
    };
  }

  const me = input.me;
  if (!me || input.meFailure) {
    return {
      kind: 'error',
      failure: input.meFailure ?? 'unreachable',
      retryHref: continueHref({ redirect, intent: intentParam }),
    };
  }

  if (!me.provisioned || me.needsConsent || !me.user) {
    return {
      kind: 'redirect',
      to: withQuery('/onboarding/consent', { redirect, intent: intentParam?.toLowerCase() }),
      reason: 'needs_consent',
    };
  }

  if (input.inviteToken) {
    return {
      kind: 'redirect',
      to: withQuery('/auth/invite', { token: input.inviteToken }),
      reason: 'pending_invite',
    };
  }

  if (redirect) return { kind: 'redirect', to: redirect, reason: 'redirect' };

  const effectiveIntent = intentParam ?? me.user.primaryIntent;
  if (!effectiveIntent) {
    return { kind: 'redirect', to: '/onboarding', reason: 'choose_intent' };
  }

  const memberships = me.memberships;
  if (effectiveIntent === 'SELLER' && memberships.length === 0) {
    if (!me.user.phoneVerified || !me.user.emailVerified) {
      return { kind: 'redirect', to: '/onboarding?step=verify&intent=SELLER', reason: 'seller_verify' };
    }
    return { kind: 'redirect', to: '/workspace/new?intent=seller', reason: 'seller_new_workspace' };
  }

  if (memberships.length > 0) {
    const last = input.lastOrgSlug
      ? memberships.find((membership) => membership.organisationSlug === input.lastOrgSlug)
      : undefined;
    if (last) return { kind: 'redirect', to: workspaceHref(last.organisationSlug), reason: 'last_workspace' };
    const first = memberships[0];
    if (effectiveIntent === 'SELLER' && first) {
      return { kind: 'redirect', to: workspaceHref(first.organisationSlug), reason: 'first_workspace' };
    }
  }

  return { kind: 'redirect', to: '/', reason: 'home' };
}
