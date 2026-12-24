'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { touchActivity } from '@/lib/auth/activity-cookie';
import { parseEmailVerification } from '@/lib/auth/email-verification';
import { isStaffEmail, safeNextPath } from '@/lib/auth/staff-gate';
import { devEmailSignInAllowed, serverEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface EmailStepState {
  step: 'email' | 'code';
  email: string;
  message: string | null;
}

const DEV_ONLY = 'E-mail sign-in is only available against the local Supabase stack. Staff sign in with Google.';

async function origin(): Promise<string> {
  const configured = serverEnv().adminBaseUrl;
  if (configured) return configured;
  const list = await headers();
  const host = list.get('x-forwarded-host') ?? list.get('host') ?? 'localhost:3001';
  const proto = list.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** Google OAuth (PKCE): the verifier cookie is set here, the callback checks the domain. */
export async function startGoogleSignIn(formData: FormData): Promise<void> {
  const next = safeNextPath(String(formData.get('next') ?? '/'));
  const env = serverEnv();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account', ...(env.workspaceDomain ? { hd: env.workspaceDomain } : {}) },
    },
  });
  if (error || !data.url) redirect('/sign-in?error=google');
  redirect(data.url);
}

/**
 * Local development only (refused server-side in hosted environments, see `devEmailSignInAllowed`):
 * real Supabase e-mail OTP against the local stack, whose codes land in its mail catcher.
 */
export async function requestEmailCode(_previous: EmailStepState, formData: FormData): Promise<EmailStepState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!devEmailSignInAllowed()) return { step: 'email', email, message: DEV_ONLY };
  if (!isStaffEmail(email, serverEnv().staffDomains)) return { step: 'email', email, message: 'Use your HunchLabs staff e-mail address.' };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) return { step: 'email', email, message: `Could not send a code: ${error.message}` };
  return { step: 'code', email, message: 'Code sent. Check the local mail catcher.' };
}

export async function verifyEmailCode(previous: EmailStepState, formData: FormData): Promise<EmailStepState> {
  const email = String(formData.get('email') ?? previous.email).trim().toLowerCase();
  const next = safeNextPath(String(formData.get('next') ?? '/'));
  if (!devEmailSignInAllowed()) return { step: 'email', email, message: DEV_ONLY };
  if (!isStaffEmail(email, serverEnv().staffDomains)) return { step: 'email', email, message: 'Use your HunchLabs staff e-mail address.' };
  const verification = parseEmailVerification(String(formData.get('code') ?? ''));
  if (!verification) return { step: 'code', email, message: 'Enter the code from the e-mail, or paste its confirmation link.' };
  const supabase = await createSupabaseServerClient();
  const { data, error } =
    'token' in verification
      ? await supabase.auth.verifyOtp({ email, token: verification.token, type: 'email' })
      : await supabase.auth.verifyOtp({ token_hash: verification.tokenHash, type: 'email' });
  if (error) return { step: 'code', email, message: 'That code did not work. Request a new one.' };
  if (data.user?.email?.toLowerCase() !== email) {
    // A pasted link can belong to another account: never keep that session.
    await supabase.auth.signOut({ scope: 'local' });
    return { step: 'email', email, message: 'That link belongs to a different account. Request a new code.' };
  }
  await touchActivity();
  redirect(next);
}
