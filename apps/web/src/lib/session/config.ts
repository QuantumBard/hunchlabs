/**
 * Public runtime configuration for the auth/session layer (Plan 01 §4, §15.2).
 *
 * Every `NEXT_PUBLIC_*` value is read as a literal `process.env.NEXT_PUBLIC_X` expression so
 * Next.js inlines it into client bundles. Values are read on every call (not cached at module
 * load) so tests can stub them.
 */

const DEFAULT_API_BASE_URL = 'http://localhost:4000';

/** Placeholders shipped in `.env.example`; treated as "not configured". */
const PLACEHOLDER_MARKERS = ['your-project-ref', 'replace-me'];

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** API origin used from the browser (`NEXT_PUBLIC_API_BASE_URL`). */
export function publicApiBaseUrl(): string {
  return trimTrailingSlash(nonEmpty(process.env.NEXT_PUBLIC_API_BASE_URL) ?? DEFAULT_API_BASE_URL);
}

/** API origin used on the server: `API_INTERNAL_BASE_URL` first (private network), then the public one. */
export function serverApiBaseUrl(): string {
  return trimTrailingSlash(
    nonEmpty(process.env.API_INTERNAL_BASE_URL) ??
      nonEmpty(process.env.NEXT_PUBLIC_API_BASE_URL) ??
      DEFAULT_API_BASE_URL,
  );
}

/** The right API origin for the current runtime. */
export function apiBaseUrl(): string {
  return typeof window === 'undefined' ? serverApiBaseUrl() : publicApiBaseUrl();
}

export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

/** Supabase project URL and publishable key, or `null` when auth is not configured here. */
export function supabasePublicConfig(): SupabasePublicConfig | null {
  const url = nonEmpty(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const publishableKey = nonEmpty(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (!url || !publishableKey) return null;
  if (PLACEHOLDER_MARKERS.some((marker) => url.includes(marker) || publishableKey.includes(marker))) {
    return null;
  }
  return { url, publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return supabasePublicConfig() !== null;
}

/** Cloudflare Turnstile site key. `null` disables the widget (local development). */
export function turnstileSiteKey(): string | null {
  return nonEmpty(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) ?? null;
}
