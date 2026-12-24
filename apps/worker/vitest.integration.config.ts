import { defineConfig } from 'vitest/config';

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs_money_test?schema=public';

/** Outbox → BullMQ against the money test database and local Redis under the `hl-money-test` prefix. */
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['./test/integration/global-setup.ts'],
    env: {
      DATABASE_URL: url,
      TEST_DATABASE_URL: url,
      REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
      REDIS_KEY_PREFIX: 'hl-money-test',
    },
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
