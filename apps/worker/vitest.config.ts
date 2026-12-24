import { defineConfig } from 'vitest/config';

/** Unit tests (no database, no Redis). Integration tests: `pnpm --filter @hunchlabs/worker test:integration`. */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/integration/**', 'node_modules/**', 'dist/**'],
  },
});
