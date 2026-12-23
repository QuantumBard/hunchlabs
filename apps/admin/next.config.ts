import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@hunchlabs/ui',
    '@hunchlabs/design-tokens',
    '@hunchlabs/contracts',
    '@hunchlabs/api-client',
    '@hunchlabs/auth',
  ],
};

export default nextConfig;
