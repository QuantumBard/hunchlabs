'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

import { publicEnv } from '../public-env';
import { adminCookieOptions } from './cookies';

let browserClient: SupabaseClient | null = null;

/** Browser client for MFA enrol/challenge and step-up; same cookie name as the server client. */
export function supabaseBrowser(): SupabaseClient {
  if (browserClient) return browserClient;
  const { supabaseUrl, supabasePublishableKey } = publicEnv();
  if (!supabaseUrl || !supabasePublishableKey) throw new Error('Supabase is not configured for the admin console.');
  browserClient = createBrowserClient(supabaseUrl, supabasePublishableKey, {
    cookieOptions: adminCookieOptions(window.location.protocol === 'https:'),
  });
  return browserClient;
}
