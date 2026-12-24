import type { NextConfig } from 'next';

/**
 * First-party PostHog proxy (Plan 01 §A1.7). posthog-js sends to `/ingest` on the web origin, so
 * the browser never calls a third-party analytics host. Without NEXT_PUBLIC_POSTHOG_HOST (local
 * dev, tests) analytics uses the console/noop transport and no rewrite is registered.
 * Example host: https://eu.i.posthog.com (assets are served from https://eu-assets.i.posthog.com).
 */
function posthogRewrites() {
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim().replace(/\/+$/, '');
  if (!host) return [];
  const assets = host.replace(/^(https:\/\/)([a-z]+)\.i\.posthog\.com$/, '$1$2-assets.i.posthog.com');
  return [
    { source: '/ingest/static/:path*', destination: `${assets}/static/:path*` },
    { source: '/ingest/:path*', destination: `${host}/:path*` },
  ];
}

const nextConfig: NextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  transpilePackages: [
    '@hunchlabs/ui',
    '@hunchlabs/design-tokens',
    '@hunchlabs/contracts',
    '@hunchlabs/api-client',
    '@hunchlabs/auth',
    '@hunchlabs/domain',
    '@hunchlabs/analytics',
  ],
  // PostHog API paths end in a slash; Next must not redirect them.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return posthogRewrites();
  },
};

export default nextConfig;
