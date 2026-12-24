/**
 * First-party cookies used by the auth layer (Plan 01 §10.3). Universal module: the readers work
 * with `cookies()` (server components, route handlers), `request.cookies` (middleware) and the
 * browser reader below.
 *
 * | Cookie        | Lifetime | Purpose                                              |
 * | ------------- | -------- | ---------------------------------------------------- |
 * | `hl_did`      | 1 year   | Random device id, sent as `X-Device-Id`.             |
 * | `hl_invite`   | 1 hour   | Pending invitation token while the user signs in.    |
 * | `hl_last_org` | 1 year   | Last workspace slug, for the post-auth router.       |
 * | `hl_aid`/`hl_attr` | 90 days | Owned by `@/lib/attribution` (growth).          |
 *
 * All are `SameSite=Lax`, `Path=/`, host-only and `Secure` on HTTPS. None carries PII.
 */
import type { Attribution } from '@hunchlabs/contracts';
import { ANONYMOUS_ID_COOKIE, ATTRIBUTION_COOKIE, readAttributionCookies } from '@/lib/attribution';

export { ANONYMOUS_ID_COOKIE, ATTRIBUTION_COOKIE };
export const DEVICE_ID_COOKIE = 'hl_did';
export const INVITE_COOKIE = 'hl_invite';
export const LAST_ORG_COOKIE = 'hl_last_org';

export const DEVICE_ID_MAX_AGE_SEC = 60 * 60 * 24 * 365;
export const INVITE_MAX_AGE_SEC = 60 * 60;
export const LAST_ORG_MAX_AGE_SEC = 60 * 60 * 24 * 365;

/** Same shape as `cookies()`, `request.cookies` and `browserCookies()`. */
export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

const INVITE_TOKEN = /^[A-Za-z0-9._~-]{32,128}$/;
const ORG_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Parses a `Cookie` header (or `document.cookie`). Malformed encodings are skipped. */
export function parseCookieHeader(header: string | null | undefined): Map<string, string> {
  const result = new Map<string, string>();
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || result.has(name)) continue;
    try {
      result.set(name, decodeURIComponent(part.slice(index + 1).trim()));
    } catch {
      // Skip values that are not valid URI encodings.
    }
  }
  return result;
}

/** A {@link CookieReader} over `document.cookie`; empty on the server. */
export function browserCookies(): CookieReader {
  return {
    get(name: string) {
      if (typeof document === 'undefined') return undefined;
      const value = parseCookieHeader(document.cookie).get(name);
      return value === undefined ? undefined : { value };
    },
  };
}

export function readBrowserCookie(name: string): string | undefined {
  return browserCookies().get(name)?.value;
}

export interface BrowserCookieOptions {
  maxAgeSec: number;
  /** Defaults to `true` on HTTPS pages. */
  secure?: boolean;
}

export function writeBrowserCookie(name: string, value: string, options: BrowserCookieOptions): void {
  if (typeof document === 'undefined') return;
  const secure = options.secure ?? (typeof location !== 'undefined' && location.protocol === 'https:');
  const attributes = ['Path=/', `Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`, 'SameSite=Lax'];
  if (secure) attributes.push('Secure');
  document.cookie = `${name}=${encodeURIComponent(value)}; ${attributes.join('; ')}`;
}

export function deleteBrowserCookie(name: string): void {
  writeBrowserCookie(name, '', { maxAgeSec: 0 });
}

function randomUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Valid `hl_did` value from a reader, or `null`. */
export function readDeviceId(reader: CookieReader): string | null {
  const value = reader.get(DEVICE_ID_COOKIE)?.value;
  return value && UUID.test(value) ? value : null;
}

/** Browser only: the `hl_did` device id, created (1 year) when missing. `null` on the server. */
export function getOrCreateDeviceId(): string | null {
  if (typeof document === 'undefined') return null;
  const existing = readDeviceId(browserCookies());
  if (existing) return existing;
  const created = randomUuid();
  writeBrowserCookie(DEVICE_ID_COOKIE, created, { maxAgeSec: DEVICE_ID_MAX_AGE_SEC });
  return created;
}

export function isInviteToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && INVITE_TOKEN.test(value);
}

/** Pending invitation token (`hl_invite`), or `null`. */
export function readInviteToken(reader: CookieReader): string | null {
  const value = reader.get(INVITE_COOKIE)?.value;
  return isInviteToken(value) ? value : null;
}

/** Browser only: remembers an invitation token for one hour while the user signs in. */
export function setInviteCookie(token: string): void {
  if (!isInviteToken(token)) return;
  writeBrowserCookie(INVITE_COOKIE, token, { maxAgeSec: INVITE_MAX_AGE_SEC });
}

export function clearInviteCookie(): void {
  deleteBrowserCookie(INVITE_COOKIE);
}

export function isOrganisationSlug(value: string | null | undefined): value is string {
  return typeof value === 'string' && ORG_SLUG.test(value);
}

/** Last visited workspace slug (`hl_last_org`), or `null`. */
export function readLastOrgSlug(reader: CookieReader): string | null {
  const value = reader.get(LAST_ORG_COOKIE)?.value;
  return isOrganisationSlug(value) ? value : null;
}

/** Browser only: remembers the workspace the user was last in (post-auth routing). */
export function rememberLastOrganisation(slug: string): void {
  if (!isOrganisationSlug(slug)) return;
  if (readBrowserCookie(LAST_ORG_COOKIE) === slug) return;
  writeBrowserCookie(LAST_ORG_COOKIE, slug, { maxAgeSec: LAST_ORG_MAX_AGE_SEC });
}

export interface BootstrapAttribution {
  anonymousId?: string;
  attribution?: Attribution;
}

/**
 * `anonymousId` + `attribution` for `POST /v1/me/bootstrap`, read with growth's
 * `readAttributionCookies` (invalid cookies are dropped there). Referral codes travel inside the
 * touches (`attribution.firstTouch`/`lastTouch.referralCode`) and the API attributes them at
 * sign-up, so no separate `referralCode` field is sent.
 */
export function bootstrapAttribution(reader: CookieReader): BootstrapAttribution {
  const values = readAttributionCookies(reader);
  return {
    ...(values.anonymousId ? { anonymousId: values.anonymousId } : {}),
    ...(values.attribution ? { attribution: values.attribution } : {}),
  };
}
