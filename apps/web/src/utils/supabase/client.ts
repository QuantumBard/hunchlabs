import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabasePublicConfig } from '@/lib/session/config';

/**
 * Browser Supabase client (a singleton inside `@supabase/ssr`). Sessions live in cookies so the
 * middleware and server components can read them; PKCE is the default flow.
 *
 * Throws when `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are missing; use
 * {@link getBrowserSupabase} where "not configured" is a normal state (local development).
 */
export const createClient = (): SupabaseClient => {
  const config = supabasePublicConfig();
  if (!config) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variables.',
    );
  }
  return createBrowserClient(config.url, config.publishableKey);
};

/** The browser client, or `null` when Supabase Auth is not configured (or on the server). */
export function getBrowserSupabase(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const config = supabasePublicConfig();
  if (!config) return null;
  return createBrowserClient(config.url, config.publishableKey);
}
