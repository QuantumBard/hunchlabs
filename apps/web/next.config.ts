import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  transpilePackages: [
    '@hunchlabs/ui',
    '@hunchlabs/design-tokens',
    '@hunchlabs/contracts',
    '@hunchlabs/api-client',
    '@hunchlabs/auth',
    '@hunchlabs/domain',
  ],
};

export default nextConfig;
