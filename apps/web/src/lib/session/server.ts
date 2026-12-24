/**
 * Server-only session helpers (server components, route handlers). Importing this module from a
 * client component fails at build time because it uses `next/headers`.
 */
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MeDto } from '@hunchlabs/contracts';
import { createClientIfConfigured } from '@/utils/supabase/server';
import { ApiError, apiRequest, toApiError } from './api';
import { serverApiBaseUrl } from './config';
import { readDeviceId, type CookieReader } from './cookies';

/** Server Supabase client over the request cookies, or `null` when auth is not configured. */
export async function getServerSupabase(): Promise<SupabaseClient | null> {
  const cookieStore = await cookies();
  return createClientIfConfigured(cookieStore);
}

/** The request's cookies as a {@link CookieReader}. */
export async function getServerCookieReader(): Promise<CookieReader> {
  return cookies();
}

/**
 * The verified access token for this request, or `null`. `getClaims()` verifies the JWT
 * (refreshing the session if needed); the raw token then comes from the same cookie session.
 */
export async function getServerAccessToken(): Promise<string | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims?.sub) return null;
    const { data: sessionData } = await supabase.auth.getSession();
    return sessionData.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export type ServerMeResult =
  | { status: 'signed_out' }
  | { status: 'ok'; me: MeDto; accessToken: string }
  | { status: 'error'; error: ApiError; accessToken: string };

/** `GET /v1/me` for this request (via `API_INTERNAL_BASE_URL` when set). */
export async function getServerMe(): Promise<ServerMeResult> {
  const accessToken = await getServerAccessToken();
  if (!accessToken) return { status: 'signed_out' };
  const cookieStore = await cookies();
  try {
    const me = await apiRequest<MeDto>('/me', {
      accessToken,
      baseUrl: serverApiBaseUrl(),
      deviceId: readDeviceId(cookieStore),
    });
    return { status: 'ok', me, accessToken };
  } catch (error) {
    return { status: 'error', error: toApiError(error), accessToken };
  }
}
