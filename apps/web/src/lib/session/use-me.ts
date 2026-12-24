'use client';

/**
 * `GET /v1/me` cache shared by every client component (no provider). Follows the session store:
 * signs-out clear it, a different user refetches it. Call `refresh()` after a change that
 * affects `/v1/me` (bootstrap, profile, contacts, MFA, memberships).
 */
import { useSyncExternalStore } from 'react';
import type { MeDto } from '@hunchlabs/contracts';
import { ApiError, apiRequest, toApiError } from './api';
import { getAccessToken, getSessionSnapshot, subscribeSession } from './use-session';

export type MeStatus = 'loading' | 'ready' | 'error' | 'signed_out';

export interface MeState {
  me: MeDto | null;
  status: MeStatus;
  error: ApiError | null;
}

export interface UseMeResult extends MeState {
  /** Refetches `/v1/me`; resolves to `null` on failure (see `error`). */
  refresh: () => Promise<MeDto | null>;
}

const INITIAL: MeState = { me: null, status: 'loading', error: null };

let meState: MeState = INITIAL;
/** Supabase user id the cache belongs to. */
let loadedFor: string | null = null;
let sequence = 0;
let sessionUnsubscribe: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit(next: MeState): void {
  meState = next;
  listeners.forEach((listener) => listener());
}

/** Fetches `/v1/me` and updates the cache. Rejects with {@link ApiError}. */
export async function loadMe(): Promise<MeDto> {
  sequence += 1;
  const current = sequence;
  const token = await getAccessToken();
  if (!token) {
    if (current === sequence) emit({ me: null, status: 'signed_out', error: null });
    throw new ApiError({ status: 401, code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
  }
  if (!meState.me && meState.status !== 'loading' && current === sequence) {
    emit({ me: null, status: 'loading', error: null });
  }
  try {
    const me = await apiRequest<MeDto>('/me', { accessToken: token });
    if (current === sequence) {
      loadedFor = me.auth.userId;
      emit({ me, status: 'ready', error: null });
    }
    return me;
  } catch (error) {
    const apiError = toApiError(error);
    if (current === sequence) emit({ me: meState.me, status: 'error', error: apiError });
    throw apiError;
  }
}

export async function refreshMe(): Promise<MeDto | null> {
  try {
    return await loadMe();
  } catch {
    return null;
  }
}

/** Puts a known-fresh `/v1/me` (e.g. from a bootstrap) in the cache. */
export function primeMe(me: MeDto): void {
  sequence += 1;
  loadedFor = me.auth.userId;
  emit({ me, status: 'ready', error: null });
}

function syncWithSession(): void {
  const session = getSessionSnapshot();
  if (session.status === 'loading') return;
  if (session.status === 'unauthenticated') {
    loadedFor = null;
    sequence += 1;
    if (meState.status !== 'signed_out' || meState.me) emit({ me: null, status: 'signed_out', error: null });
    return;
  }
  const userId = session.user?.id ?? null;
  if (userId === loadedFor) return;
  loadedFor = userId;
  if (meState.me && meState.me.auth.userId !== userId) emit({ me: null, status: 'loading', error: null });
  loadMe().catch(() => undefined);
}

function subscribeMe(listener: () => void): () => void {
  listeners.add(listener);
  if (!sessionUnsubscribe) {
    sessionUnsubscribe = subscribeSession(syncWithSession);
    syncWithSession();
  }
  return () => {
    listeners.delete(listener);
  };
}

function getMeSnapshot(): MeState {
  return meState;
}

function getMeServerSnapshot(): MeState {
  return INITIAL;
}

/** `{ me, status, error, refresh }` for client components. */
export function useMe(): UseMeResult {
  const snapshot = useSyncExternalStore(subscribeMe, getMeSnapshot, getMeServerSnapshot);
  return { ...snapshot, refresh: refreshMe };
}
