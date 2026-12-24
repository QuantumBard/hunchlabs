/**
 * apps/web compiles TSX with `jsx: preserve` (for Next), so Vitest's esbuild emits classic
 * `React.createElement` calls. Import this first in tests that render components from `src/`.
 */
import * as React from 'react';

(globalThis as { React?: typeof React }).React = React;
