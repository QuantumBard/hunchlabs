import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { cookies } from 'next/headers';
import { supabasePublicConfig } from '@/lib/session/config';

type CookieStore = Awaited<ReturnType<typeof cookies>>;

function build(cookieStore: CookieStore, url: string, key: string): SupabaseClient {
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only. The middleware
          // refreshes sessions, so this can be ignored.
        }
      },
    },
  });
}

/**
 * Server Supabase client over Next's cookie store (server components, route handlers, server
 * actions). Throws when the public Supabase env vars are missing; see {@link createClientIfConfigured}.
 */
export const createClient = (cookieStore: CookieStore): SupabaseClient => {
  const config = supabasePublicConfig();
  if (!config) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variables.',
    );
  }
  return build(cookieStore, config.url, config.publishableKey);
};

/** Like {@link createClient}, but `null` when Supabase Auth is not configured here. */
export function createClientIfConfigured(cookieStore: CookieStore): SupabaseClient | null {
  const config = supabasePublicConfig();
  return config ? build(cookieStore, config.url, config.publishableKey) : null;
}
