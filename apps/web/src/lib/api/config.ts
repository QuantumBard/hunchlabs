import { resolveApiBaseUrl } from '@hunchlabs/api-client';

/**
 * API origins. `NEXT_PUBLIC_API_BASE_URL` is inlined into the browser bundle; server code prefers
 * `API_INTERNAL_BASE_URL` (direct Cloud Run URL, no CDN hop). Neither includes `/v1`.
 */
export function browserApiBaseUrl(): string {
  return resolveApiBaseUrl({ server: false, publicBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL });
}

export function serverApiBaseUrl(): string {
  return resolveApiBaseUrl({
    server: true,
    internalBaseUrl: process.env.API_INTERNAL_BASE_URL,
    publicBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  });
}

/** Public origin of this web app (canonical URLs, share links). */
export function appBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_APP_BASE_URL?.trim();
  return value ? value.replace(/\/+$/, '') : 'http://localhost:3000';
}

/** ISR window for public pages (seconds). Plan 02 §14.4: ≤ 600; on-demand revalidation by tag. */
export const PUBLIC_REVALIDATE_SECONDS = 300;
