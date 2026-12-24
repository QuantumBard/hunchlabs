'use client';

/**
 * Browser session store (no provider needed): a module-level store over
 * `supabase.auth.onAuthStateChange`, read with `useSyncExternalStore`. The Supabase client is
 * created lazily on first subscribe, never during render or on the server.
 */
import { useSyncExternalStore } from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/utils/supabase/client';
import { ApiError } from './api';
import { isSupabaseConfigured } from './config';

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface SessionState {
  status: SessionStatus;
  /** False when Supabase Auth env vars are missing (local development without auth). */
  configured: boolean;
  session: Session | null;
  user: User | null;
  accessToken: string | null;
}

const LOADING_CONFIGURED: SessionState = { status: 'loading', configured: true, session: null, user: null, accessToken: null };
const LOADING_UNCONFIGURED: SessionState = { status: 'loading', configured: false, session: null, user: null, accessToken: null };

/**
 * Before the browser session is known (server render, hydration). `configured` comes from
 * inlined `NEXT_PUBLIC_*` values, so server and client agree; one of two stable objects keeps
 * `useSyncExternalStore` from re-rendering.
 */
function loadingSnapshot(): SessionState {
  return isSupabaseConfigured() ? LOADING_CONFIGURED : LOADING_UNCONFIGURED;
}

/** `null` until the browser session is first read. */
let state: SessionState | null = null;
let started = false;
const listeners = new Set<() => void>();

function emit(next: SessionState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function applySession(session: Session | null): void {
  const accessToken = session?.access_token ?? null;
  const userId = session?.user?.id ?? null;
  const status: SessionStatus = session ? 'authenticated' : 'unauthenticated';
  if (
    state &&
    state.status === status &&
    state.accessToken === accessToken &&
    (state.user?.id ?? null) === userId &&
    state.user === (session?.user ?? null)
  ) {
    return;
  }
  emit({ status, configured: true, session, user: session?.user ?? null, accessToken });
}

function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const supabase = getBrowserSupabase();
  if (!supabase) {
    emit({ status: 'unauthenticated', configured: false, session: null, user: null, accessToken: null });
    return;
  }
  supabase.auth.onAuthStateChange((_event, session) => {
    // Only record state here: calling other Supabase methods inside this callback can deadlock.
    applySession(session);
  });
  supabase.auth
    .getSession()
    .then(({ data }) => applySession(data.session))
    .catch(() => applySession(null));
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
  };
}

export function getSessionSnapshot(): SessionState {
  return state ?? loadingSnapshot();
}

function getServerSnapshot(): SessionState {
  return loadingSnapshot();
}

/** Current Supabase session for client components. `loading` on the server and until hydrated. */
export function useSession(): SessionState {
  return useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSnapshot);
}

/** The browser Supabase client; throws an `AUTH_UNAVAILABLE` {@link ApiError} when not configured. */
export function requireSupabase(): SupabaseClient {
  const supabase = getBrowserSupabase();
  if (!supabase) {
    throw new ApiError({
      status: 0,
      code: 'AUTH_UNAVAILABLE',
      message: 'Sign-in is not configured in this environment.',
    });
  }
  return supabase;
}

/** A valid access token (refreshed if it is about to expire), or `null` when signed out. */
export async function getAccessToken(): Promise<string | null> {
  const supabase = getBrowserSupabase();
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    applySession(data.session);
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Forces a token refresh (after MFA step-up or a contact change) and returns the new token. */
export async function refreshAccessToken(): Promise<string | null> {
  const supabase = getBrowserSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.refreshSession();
  if (error) return getAccessToken();
  applySession(data.session);
  return data.session?.access_token ?? null;
}

export type SignOutScope = 'local' | 'others' | 'global';

/**
 * Signs out: `local` (this device), `others` (every other device) or `global` (everywhere).
 * Local state is cleared even if the network call fails.
 */
export async function signOut(scope: SignOutScope = 'local'): Promise<void> {
  const supabase = getBrowserSupabase();
  if (!supabase) return;
  try {
    await supabase.auth.signOut({ scope });
  } finally {
    if (scope !== 'others') applySession(null);
  }
}
