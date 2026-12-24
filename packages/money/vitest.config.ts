import { defineConfig } from 'vitest/config';

/** Unit tests: pure functions and adapters, no database or network. */
export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
  },
});
