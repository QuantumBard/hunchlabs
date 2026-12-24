/**
 * First-party attribution cookies (Plan 03 G2, Plan 01 §10.3, Plan 02 §14.3-5).
 *
 * - `hl_aid`: random anonymous id (UUID v4). Not a fingerprint.
 * - `hl_attr`: allow-listed first/last touch (UTM source/medium/campaign, channel, share code,
 *   referral code, landing path, time). At most 1 KB on the wire, no PII, 90 days.
 *
 * Both cookies are `SameSite=Lax`, host-only, `Path=/`, `Secure` in hosted environments, and
 * readable by the page (not HttpOnly) because the API is cookie-less: the browser sends
 * `anonymousId` + `attribution` in request bodies (`POST /v1/waitlist`, `POST /v1/me/bootstrap`).
 *
 * This module is universal (middleware, server components, browser). `applyAttribution()` is the
 * middleware entry point. Cacheable public pages (marketing, `/b/*`, `/s/*`) must never carry
 * `Set-Cookie`, so the middleware matcher skips them and `captureAttributionInBrowser()` runs
 * there instead, with the same rules.
 */
import type { Attribution, AttributionTouch } from '@hunchlabs/contracts';
import type { NextRequest, NextResponse } from 'next/server';

export const ANONYMOUS_ID_COOKIE = 'hl_aid';
export const ATTRIBUTION_COOKIE = 'hl_attr';
/** 90-day attribution window (Plan 03 G2). */
export const ATTRIBUTION_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 90;
/** Cap on the encoded cookie value, as sent in the `Cookie` header. */
export const ATTRIBUTION_COOKIE_MAX_BYTES = 1024;
const COOKIE_VERSION = 1;

/** Query parameters read from a landing URL. Anything else is ignored. */
export const ATTRIBUTION_QUERY_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'ch', 'ref'] as const;

/** Share-link channel codes (`?ch=`) → analytics channel (Plan 03 G2/G3, §9.2). */
export const SHARE_CHANNEL_CODES = {
  wa: 'whatsapp',
  ig: 'instagram',
  qr: 'qr',
  em: 'email',
  li: 'linkedin',
  other: 'other',
} as const;
export type ShareChannelCode = keyof typeof SHARE_CHANNEL_CODES;
export type AttributionChannel = (typeof SHARE_CHANNEL_CODES)[ShareChannelCode];
export type AttributionRefType = NonNullable<AttributionTouch['refType']>;

const CHANNELS = new Set<string>(Object.values(SHARE_CHANNEL_CODES));
const REF_TYPES = new Set<string>([
  'seller_share',
  'buyer_share',
  'discovery',
  'digest',
  'search',
  'ad',
  'partner',
  'embed',
  'direct',
  'unknown',
]);
const PAID_MEDIA = new Set(['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'display', 'ad', 'ads', 'sponsored']);
const PARTNER_MEDIA = new Set(['partner', 'affiliate', 'creator']);
const EMBED_MEDIA = new Set(['embed', 'widget']);
const SEARCH_HOSTS = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu|brave)\.[a-z.]+$/i;

const TOKEN = /^[A-Za-z0-9._~-]+$/;
const TOKEN_MAX = 64;
const LANDING_PATH_MAX = 100;
/** Ten or more digits in a row look like a phone number: never store them. */
const PHONE_LIKE = /\d{10,}/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHARE_PATH = /^\/b\/([A-Za-z0-9]{8})(?:\/|$)/;

/** Compact on-cookie touch. Keys are short to stay well inside 1 KB. */
interface StoredTouch {
  /** utm_source */ s?: string;
  /** utm_medium */ m?: string;
  /** utm_campaign */ c?: string;
  /** refType */ t?: AttributionRefType;
  /** channel */ ch?: AttributionChannel;
  /** shareCode */ sc?: string;
  /** referralCode */ r?: string;
  /** landingPath */ p?: string;
  /** seenAt, ISO-8601 to the second */ at?: string;
}

export interface StoredAttribution {
  v: typeof COOKIE_VERSION;
  f?: StoredTouch;
  l?: StoredTouch;
}

/**
 * Normalises one untrusted value into a URL-safe token, or drops it. Whitespace becomes `_`;
 * anything else outside the allow-list (e.g. `@`, `+`, `%`) drops the whole value, so an email
 * address or phone number pasted into a UTM parameter is never stored.
 */
export function sanitizeToken(raw: string | null | undefined): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const value = raw.trim().replace(/\s+/g, '_');
  if (value.length === 0 || value.length > TOKEN_MAX) return undefined;
  if (!TOKEN.test(value) || PHONE_LIKE.test(value)) return undefined;
  return value;
}

/** Path only (no query, fragment or host), truncated; `undefined` when unusable. */
export function sanitizeLandingPath(pathname: string | null | undefined): string | undefined {
  if (!pathname || !pathname.startsWith('/')) return undefined;
  const path = pathname.split(/[?#]/, 1)[0] ?? '';
  if (/\s/.test(path) || PHONE_LIKE.test(path)) return undefined;
  return path.length > LANDING_PATH_MAX ? path.slice(0, LANDING_PATH_MAX) : path;
}

export function parseShareChannel(raw: string | null | undefined): AttributionChannel | undefined {
  if (!raw) return undefined;
  const value = raw.trim().toLowerCase();
  if (value in SHARE_CHANNEL_CODES) return SHARE_CHANNEL_CODES[value as ShareChannelCode];
  return CHANNELS.has(value) ? (value as AttributionChannel) : undefined;
}

function hostOf(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isoSecond(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

/** `{ a: string | undefined }` → `{ a?: string }` (compatible with `exactOptionalPropertyTypes`). */
type Compact<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

function compact<T extends object>(value: T): Compact<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Compact<T>;
}

export interface TouchContext {
  url: URL;
  /** `Referer` header, or `document.referrer`. */
  referrer?: string | null;
  now?: Date;
}

/**
 * Derives a touch from a landing request, or `null` when the request carries no attribution
 * signal (internal navigation, or a direct revisit). `isFirstVisit` lets a parameter-less first
 * visit still record a `direct`/`search`/`unknown` first touch.
 */
export function touchFromRequest(context: TouchContext, isFirstVisit: boolean): StoredTouch | null {
  const { url } = context;
  const params = url.searchParams;
  const s = sanitizeToken(params.get('utm_source'));
  const m = sanitizeToken(params.get('utm_medium'));
  const c = sanitizeToken(params.get('utm_campaign'));
  const ch = parseShareChannel(params.get('ch'));
  const r = sanitizeToken(params.get('ref'));
  const sc = SHARE_PATH.exec(url.pathname)?.[1];
  const referrerHost = hostOf(context.referrer);
  const internal = referrerHost !== undefined && referrerHost === url.hostname.toLowerCase();
  const search = referrerHost !== undefined && !internal && SEARCH_HOSTS.test(referrerHost);
  const hasCampaign = s !== undefined || m !== undefined || c !== undefined || ch !== undefined || r !== undefined;

  if (!hasCampaign) {
    if (internal) return null;
    if (!isFirstVisit && !search && referrerHost === undefined) return null;
  }

  const medium = m?.toLowerCase();
  let t: AttributionRefType;
  if (medium && PAID_MEDIA.has(medium)) t = 'ad';
  else if (medium && PARTNER_MEDIA.has(medium)) t = 'partner';
  else if (medium && EMBED_MEDIA.has(medium)) t = 'embed';
  else if (medium === 'digest' || c?.toLowerCase().startsWith('digest')) t = 'digest';
  else if (sc && r) t = 'buyer_share';
  else if (sc && ch) t = 'seller_share';
  else if (search) t = 'search';
  else if (hasCampaign) t = 'unknown';
  else if (referrerHost === undefined) t = 'direct';
  else t = 'unknown';

  return compact({
    s,
    m,
    c,
    t,
    ch,
    sc,
    r,
    p: sanitizeLandingPath(url.pathname),
    at: isoSecond(context.now ?? new Date()),
  });
}

/** Serialised value as it will appear in the `Cookie` header (`encodeURIComponent`). */
export function encodedCookieLength(value: string): number {
  return encodeURIComponent(value).length;
}

/** Removal order when the cookie would exceed 1 KB: least useful fields first. */
const SHRINK_STEPS: Array<(value: StoredAttribution) => void> = [
  (v) => void (v.l && delete v.l.p),
  (v) => void (v.f && delete v.f.p),
  (v) => void (v.f && delete v.f.c),
  (v) => void (v.f && delete v.f.m),
  (v) => void (v.l && delete v.l.c),
  (v) => void delete v.f,
];

/** JSON for the cookie, shrunk until its encoded form fits in 1 KB. */
export function serializeAttribution(value: StoredAttribution): string {
  const working: StoredAttribution = JSON.parse(JSON.stringify(value)) as StoredAttribution;
  let json = JSON.stringify(working);
  for (const step of SHRINK_STEPS) {
    if (encodedCookieLength(json) <= ATTRIBUTION_COOKIE_MAX_BYTES) break;
    step(working);
    json = JSON.stringify(working);
  }
  if (encodedCookieLength(json) > ATTRIBUTION_COOKIE_MAX_BYTES) {
    // Unreachable with 64-char tokens, kept as a hard guarantee.
    json = JSON.stringify({ v: COOKIE_VERSION });
  }
  return json;
}

function validTouch(raw: unknown): StoredTouch | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const token = (key: string) => (typeof input[key] === 'string' ? sanitizeToken(input[key] as string) : undefined);
  const t = typeof input.t === 'string' && REF_TYPES.has(input.t) ? (input.t as AttributionRefType) : undefined;
  const ch = typeof input.ch === 'string' && CHANNELS.has(input.ch) ? (input.ch as AttributionChannel) : undefined;
  const p = typeof input.p === 'string' ? sanitizeLandingPath(input.p) : undefined;
  const at =
    typeof input.at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(input.at) ? input.at : undefined;
  const touch = compact({ s: token('s'), m: token('m'), c: token('c'), t, ch, sc: token('sc'), r: token('r'), p, at });
  return Object.keys(touch).length > 0 ? touch : undefined;
}

/** Parses and re-validates a cookie value; anything unexpected is dropped, never trusted. */
export function parseAttributionCookie(raw: string | null | undefined): StoredAttribution | null {
  if (!raw || raw.length > ATTRIBUTION_COOKIE_MAX_BYTES * 2) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    try {
      decoded = JSON.parse(decodeURIComponent(raw));
    } catch {
      return null;
    }
  }
  if (!decoded || typeof decoded !== 'object' || (decoded as { v?: unknown }).v !== COOKIE_VERSION) return null;
  const value = decoded as { f?: unknown; l?: unknown };
  return compact({ v: COOKIE_VERSION as typeof COOKIE_VERSION, f: validTouch(value.f), l: validTouch(value.l) });
}

export function isAnonymousId(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID.test(value);
}

function randomId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  // `randomUUID` needs a secure context; plain-HTTP previews fall back to getRandomValues (v4).
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface AttributionState {
  anonymousId?: string | null | undefined;
  cookie?: string | null | undefined;
}

export interface AttributionUpdate {
  anonymousId: string;
  attribution: StoredAttribution;
  /** `hl_aid` must be (re)written. */
  writeAnonymousId: boolean;
  /** `hl_attr` must be (re)written with `cookieValue`. */
  writeAttribution: boolean;
  cookieValue: string;
}

/**
 * Pure core shared by middleware and browser. First touch is written once; last touch is
 * replaced by every later touch that carries a signal (campaign parameters, share link, search
 * or external referrer). Returns which cookies need writing so unchanged responses carry no
 * `Set-Cookie`.
 */
export function computeAttributionUpdate(
  context: TouchContext,
  state: AttributionState,
  generateId: () => string = randomId,
): AttributionUpdate {
  const existingId = isAnonymousId(state.anonymousId) ? state.anonymousId : null;
  const existing = parseAttributionCookie(state.cookie);
  const firstVisit = existing === null || (!existing.f && !existing.l);
  const touch = touchFromRequest(context, firstVisit);

  const attribution: StoredAttribution = existing ?? { v: COOKIE_VERSION };
  let changed = false;
  if (touch) {
    if (!attribution.f) attribution.f = touch;
    else attribution.l = touch;
    changed = true;
  }
  const anonymousId = existingId ?? generateId();
  const cookieValue = serializeAttribution(attribution);
  return {
    anonymousId,
    attribution: parseAttributionCookie(cookieValue) ?? { v: COOKIE_VERSION },
    writeAnonymousId: existingId === null || changed,
    writeAttribution: changed,
    cookieValue,
  };
}

export interface AttributionCookieOptions {
  /** Defaults to HTTPS or `NODE_ENV=production` (hosted environments). */
  secure?: boolean;
}

function isSecure(url: URL, options: AttributionCookieOptions): boolean {
  if (options.secure !== undefined) return options.secure;
  return url.protocol === 'https:' || process.env.NODE_ENV === 'production';
}

/**
 * Middleware entry point: reads `hl_aid`/`hl_attr` from the request and writes them on the
 * response when they change. Call it only for routes the middleware matcher includes; never for
 * cacheable public routes (marketing pages, `/b/*`, `/brands/*`, `/s/*`, `/og/*`, sitemap, robots).
 */
export function applyAttribution<T extends NextResponse>(
  request: NextRequest,
  response: T,
  options: AttributionCookieOptions = {},
): T {
  const update = computeAttributionUpdate(
    { url: request.nextUrl, referrer: request.headers.get('referer') },
    {
      anonymousId: request.cookies.get(ANONYMOUS_ID_COOKIE)?.value,
      cookie: request.cookies.get(ATTRIBUTION_COOKIE)?.value,
    },
  );
  const base = {
    path: '/',
    sameSite: 'lax' as const,
    secure: isSecure(request.nextUrl, options),
    httpOnly: false,
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SEC,
  };
  if (update.writeAnonymousId) response.cookies.set({ name: ANONYMOUS_ID_COOKIE, value: update.anonymousId, ...base });
  if (update.writeAttribution) response.cookies.set({ name: ATTRIBUTION_COOKIE, value: update.cookieValue, ...base });
  return response;
}

function toContractTouch(touch: StoredTouch | undefined): AttributionTouch | undefined {
  if (!touch) return undefined;
  const value = compact({
    utmSource: touch.s,
    utmMedium: touch.m,
    utmCampaign: touch.c,
    refType: touch.t,
    channel: touch.ch,
    shareCode: touch.sc,
    referralCode: touch.r,
    landingPath: touch.p,
    seenAt: touch.at,
  });
  return Object.keys(value).length > 0 ? value : undefined;
}

/** Converts the cookie into the contract's `attributionSchema` shape (bootstrap, waitlist). */
export function toContractAttribution(
  stored: StoredAttribution | null,
  selfReportedSource?: string,
): Attribution | undefined {
  const firstTouch = toContractTouch(stored?.f);
  const lastTouch = toContractTouch(stored?.l);
  const reported = sanitizeToken(selfReportedSource);
  const value = compact({ firstTouch, lastTouch, selfReportedSource: reported });
  return Object.keys(value).length > 0 ? value : undefined;
}

/** The referral code a visitor arrived with (last touch wins), for sign-up and the waitlist. */
export function referralCodeFrom(stored: StoredAttribution | null): string | undefined {
  return stored?.l?.r ?? stored?.f?.r;
}

interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/**
 * Values for `POST /v1/me/bootstrap` / `POST /v1/waitlist` from a cookie store
 * (`cookies()` in a server component, `request.cookies` in middleware or a route handler).
 */
export function readAttributionCookies(cookies: CookieReader): AttributionValues {
  const anonymousId = cookies.get(ANONYMOUS_ID_COOKIE)?.value;
  const stored = parseAttributionCookie(cookies.get(ATTRIBUTION_COOKIE)?.value);
  return compact({
    anonymousId: isAnonymousId(anonymousId) ? anonymousId : undefined,
    attribution: toContractAttribution(stored),
    referralCode: referralCodeFrom(stored),
  });
}

// ---------------------------------------------------------------------------------------------
// Browser side (cacheable public pages, where middleware never runs)
// ---------------------------------------------------------------------------------------------

function readBrowserCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function writeBrowserCookie(name: string, value: string, secure: boolean): void {
  const attributes = [`Path=/`, `Max-Age=${ATTRIBUTION_COOKIE_MAX_AGE_SEC}`, 'SameSite=Lax'];
  if (secure) attributes.push('Secure');
  document.cookie = `${name}=${encodeURIComponent(value)}; ${attributes.join('; ')}`;
}

/**
 * Applies the same rules from the browser (no-op on the server). Returns the current values so
 * callers can attach them to a request body.
 */
export interface AttributionValues {
  anonymousId?: string;
  attribution?: Attribution;
  referralCode?: string;
}

export function captureAttributionInBrowser(): AttributionValues {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {};
  const url = new URL(window.location.href);
  const update = computeAttributionUpdate(
    { url, referrer: document.referrer || null },
    { anonymousId: readBrowserCookie(ANONYMOUS_ID_COOKIE), cookie: readBrowserCookie(ATTRIBUTION_COOKIE) },
  );
  const secure = url.protocol === 'https:';
  if (update.writeAnonymousId) writeBrowserCookie(ANONYMOUS_ID_COOKIE, update.anonymousId, secure);
  if (update.writeAttribution) writeBrowserCookie(ATTRIBUTION_COOKIE, update.cookieValue, secure);
  return compact({
    anonymousId: update.anonymousId,
    attribution: toContractAttribution(update.attribution),
    referralCode: referralCodeFrom(update.attribution),
  });
}

/** Current values without writing anything (e.g. right before a form submit). */
export function readAttributionInBrowser(): AttributionValues {
  if (typeof document === 'undefined') return {};
  return readAttributionCookies({
    get: (name) => {
      const value = readBrowserCookie(name);
      return value === undefined ? undefined : { value };
    },
  });
}
