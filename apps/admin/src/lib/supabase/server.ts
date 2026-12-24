import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { serverEnv } from '../env';
import { publicEnv } from '../public-env';
import { adminCookieOptions } from './cookies';

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set for the admin console.');
  }
}

/**
 * Server Components, Route Handlers and Server Actions. Cookie writes only succeed in Route
 * Handlers and Server Actions; during a Server Component render the middleware has already
 * refreshed the session, so a failed write is safe to ignore.
 */
export async function createSupabaseServerClient() {
  const { supabaseUrl, supabasePublishableKey } = publicEnv();
  if (!supabaseUrl || !supabasePublishableKey) throw new SupabaseNotConfiguredError();
  const store = await cookies();
  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookieOptions: adminCookieOptions(serverEnv().secureCookies),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Component render: ignored (see above).
        }
      },
    },
  });
}
