import { testDatabaseUrl } from '@hunchlabs/database/testing';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const url = testDatabaseUrl();

/** API integration tests against the separate test database (never the dev database). */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['./test/integration/global-setup.ts'],
    env: { DATABASE_URL: url, DIRECT_URL: url, TEST_DATABASE_URL: url },
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
