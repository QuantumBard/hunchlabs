import { defineConfig } from 'vitest/config';

/** Unit tests: no database. DB-backed tests live in test/integration (vitest.integration.config.ts). */
export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
    env: { DATABASE_URL: 'postgresql://unit-tests-have-no-database@127.0.0.1:1/none' },
  },
});
