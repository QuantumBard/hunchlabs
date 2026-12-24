import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Unit tests (no database). SWC keeps Nest's decorator metadata, which esbuild drops. */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/unit/**/*.test.ts'],
    env: { DATABASE_URL: 'postgresql://unit-tests-have-no-database@127.0.0.1:1/none' },
  },
});
