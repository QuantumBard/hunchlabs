import { defineConfig } from 'vitest/config';

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs_money_test?schema=public';

/** Money engine integration tests against the dedicated test database (never the dev database). */
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['./test/integration/global-setup.ts'],
    env: { DATABASE_URL: url, TEST_DATABASE_URL: url },
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
