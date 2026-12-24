'use client';

import { useEffect, useState } from 'react';
import { ApiError, apiRequest, toApiError } from '@/lib/session/api';
import { getAccessToken } from '@/lib/session/use-session';

export type Load<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: ApiError };

/**
 * `GET /v1{path}` with the session token. `null` path = not ready yet (stays loading). Bump
 * `version` to refetch; the previous data stays on screen until the new response arrives.
 */
export function useAccountResource<T>(path: string | null, version = 0, organisationId?: string | null): Load<T> {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  useEffect(() => {
    if (!path) return;
    let active = true;
    getAccessToken()
      .then((token) =>
        apiRequest<T>(path, { accessToken: token, ...(organisationId ? { organisationId } : {}) }),
      )
      .then((data) => {
        if (active) setState({ status: 'ready', data });
      })
      .catch((loadError: unknown) => {
        if (active) setState({ status: 'error', error: toApiError(loadError) });
      });
    return () => {
      active = false;
    };
  }, [path, version, organisationId]);
  return state;
}
