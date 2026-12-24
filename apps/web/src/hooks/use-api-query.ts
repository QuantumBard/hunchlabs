'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface ApiQueryState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Fetches again (keeps the current data visible meanwhile). */
  reload: () => void;
  /** Optimistic or post-mutation update without refetching. */
  setData: (next: T | ((previous: T | undefined) => T)) => void;
}

interface Settled<T> {
  key: string | null;
  version: number;
  data: T | undefined;
  error: unknown;
}

/**
 * Tiny SWR-style hook for client islands. `key` identifies the request (pass `null` to skip);
 * a new key or `reload()` fetches again and aborts the stale request. `loading` is derived from
 * whether the settled result belongs to the current key/version, so no state is set synchronously
 * in an effect.
 */
export function useApiQuery<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>): ApiQueryState<T> {
  const [version, setVersion] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>({ key: null, version: -1, data: undefined, error: null });
  // Latest fetcher without re-running the request effect on every render. (Next's bundled React
  // does not export `useEffectEvent` yet, so a ref updated after each commit stands in for it.)
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    fetcherRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setSettled({ key, version, data, error: null });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setSettled((previous) => ({ key, version, data: previous.data, error }));
      },
    );
    return () => controller.abort();
  }, [key, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setData = useCallback((next: T | ((previous: T | undefined) => T)) => {
    setSettled((previous) => ({
      ...previous,
      error: null,
      data: typeof next === 'function' ? (next as (p: T | undefined) => T)(previous.data) : next,
    }));
  }, []);

  const loading = key !== null && (settled.key !== key || settled.version !== version);
  return { data: settled.data, error: loading ? null : settled.error, loading, reload, setData };
}
