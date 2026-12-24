import { defineConfig } from 'vitest/config';

import { testDatabaseUrl } from './src/testing.js';

const url = testDatabaseUrl();

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['./test/integration/global-setup.ts'],
    // Never touch the dev database from tests.
    env: { DATABASE_URL: url, DIRECT_URL: url, TEST_DATABASE_URL: url },
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
