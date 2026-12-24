/**
 * Dev e-mail sign-in input (local Supabase stack only). Supabase's default templates send a
 * confirmation link instead of a code, so the form also accepts that link or its token hash.
 * Either way Supabase verifies it; nothing here grants a session.
 */
export type EmailVerification = { token: string } | { tokenHash: string };

export function parseEmailVerification(input: string): EmailVerification | null {
  const value = input.trim();
  if (/^\d{6,10}$/.test(value)) return { token: value };
  let candidate = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      candidate = new URL(value).searchParams.get('token') ?? '';
    } catch {
      return null;
    }
  }
  return /^[a-f0-9]{32,128}$/i.test(candidate) ? { tokenHash: candidate.toLowerCase() } : null;
}
