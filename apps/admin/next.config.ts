import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null; // Malformed values are reported by env validation at runtime.
  }
}

const apiOrigin = originOf(process.env.NEXT_PUBLIC_API_BASE_URL);
const supabaseOrigin = originOf(process.env.NEXT_PUBLIC_SUPABASE_URL);

/** Origins the browser may call: the API and Supabase Auth (MFA, token refresh). */
function connectSources(): string {
  const sources = new Set<string>(["'self'"]);
  for (const origin of [apiOrigin, supabaseOrigin]) if (origin) sources.add(origin);
  if (isDev) {
    sources.add('http://localhost:4000');
    sources.add('ws://localhost:*');
  }
  return [...sources].join(' ');
}

/**
 * Image origins. Hosted media are https (R2 public URLs, Supabase Storage). Outside hosted envs the
 * API serves uploads itself (`LocalObjectStorage` under `API_BASE_URL`), so listing images, labels
 * and KYB thumbnails come from the API origin over http.
 */
function imageSources(): string {
  const sources = new Set<string>(["'self'", 'data:', 'blob:', 'https:']);
  for (const origin of [supabaseOrigin, apiOrigin]) if (origin) sources.add(origin);
  if (isDev) sources.add('http://localhost:4000');
  return [...sources].join(' ');
}

/**
 * Admin hardening headers (Plan 01 §7.3): CSP `default-src 'self'`, no framing, never indexed,
 * never cached. Next.js needs inline scripts for hydration and `unsafe-eval` in dev only.
 */
function securityHeaders() {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    // TOTP QR codes arrive as data: URLs; listing images are signed Storage URLs (http locally).
    `img-src ${imageSources()}`,
    `connect-src ${connectSources()}`,
    // Nothing is embedded: KYB documents open in a new tab.
    "frame-src 'none'",
    "frame-ancestors 'none'",
    // Google sign-in posts to a server action that redirects through Supabase Auth to Google.
    `form-action 'self'${supabaseOrigin ? ` ${supabaseOrigin}` : ''} https://accounts.google.com`,
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Cache-Control', value: 'private, no-store' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
  ];
}

const nextConfig: NextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  poweredByHeader: false,
  transpilePackages: [
    '@hunchlabs/ui',
    '@hunchlabs/design-tokens',
    '@hunchlabs/contracts',
    '@hunchlabs/api-client',
    '@hunchlabs/auth',
  ],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders() }];
  },
};

export default nextConfig;
