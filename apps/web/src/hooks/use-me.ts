'use client';

import { useCallback } from 'react';
import type { MeDto } from '@hunchlabs/contracts';
import { refreshMe as refreshSessionMe, useMe as useSessionMe } from '@/lib/session/use-me';

/**
 * `/v1/me` for seller, buyer and checkout islands: a thin view over the auth module's shared
 * `/v1/me` cache (`@/lib/session/use-me`), so sign-in, OTP verification and org creation update
 * every component at once.
 */
export interface MeState {
  me: MeDto | null;
  loading: boolean;
  error: unknown;
  signedIn: boolean;
  /** Signed in with a verified phone (required before any pre-order). */
  phoneVerified: boolean;
  reload: () => Promise<void>;
}

/** Re-reads `/v1/me` (after OTP verification, org creation or bootstrap). */
export async function refreshMe(): Promise<void> {
  await refreshSessionMe();
}

export function useMe(): MeState {
  const { me, status, error } = useSessionMe();
  const reload = useCallback(() => refreshMe(), []);
  return {
    me,
    loading: status === 'loading',
    error: status === 'error' ? error : null,
    signedIn: me !== null,
    phoneVerified: Boolean(me?.user?.phoneVerified),
    reload,
  };
}

/** Same-origin sign-in link that returns here afterwards (Plan 01 §15.2). */
export function signInHref(redirectPath: string): string {
  const safe = redirectPath.startsWith('/') && !redirectPath.startsWith('//') ? redirectPath : '/';
  return `/auth/signin?redirect=${encodeURIComponent(safe)}`;
}
