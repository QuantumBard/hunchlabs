'use client';

import { useCallback, useState } from 'react';
import { defaultIdempotencyKey } from '@hunchlabs/api-client';

/**
 * One key per user intent for 🔑 commands: retries of the same submission reuse it (no double
 * reservation, payout account or publish); call `reset()` once the intent changes or succeeds.
 */
export function useIdempotencyKey(): [string, () => void] {
  const [key, setKey] = useState(() => defaultIdempotencyKey());
  const reset = useCallback(() => setKey(defaultIdempotencyKey()), []);
  return [key, reset];
}
