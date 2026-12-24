/**
 * Shared setup for DOM tests (import first, with `// @vitest-environment jsdom` in the file).
 *
 * apps/web compiles TSX with `jsx: preserve` for Next, so Vitest's esbuild falls back to the
 * classic runtime (`React.createElement`). Exposing React globally lets components from `src/`
 * render in tests without per-file React imports. Harmless once the config uses `jsx: automatic`.
 */
import * as React from 'react';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

(globalThis as { React?: typeof React }).React = React;

afterEach(() => {
  cleanup();
});
