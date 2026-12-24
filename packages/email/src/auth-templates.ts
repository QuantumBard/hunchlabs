import { codeBlockHtml, escapeHtml, htmlLayout } from './layout.js';

/**
 * Supabase Auth e-mail templates (Plan 01 T11, §3.3): code-only. Each mail carries the 6-digit
 * `{{ .Token }}` (valid 10 minutes) and no sign-in link, so a code typed on the page that asked
 * for it is the only way in (no link prefetching, no cross-device surprises). The only links are
 * the legal footer. Bodies are Go templates rendered by Supabase Auth; export them with
 * `pnpm --filter @hunchlabs/email export:supabase-templates`.
 */

/** Supabase template slots (`[auth.email.template.<slot>]` in supabase/config.toml). */
export type SupabaseAuthTemplateSlot = 'confirmation' | 'magic_link' | 'email_change' | 'recovery' | 'reauthentication';

/** Our keys for the same templates (also accepted by `renderEmailTemplate` for previews). */
export type AuthCodeTemplateKey = 'auth_signup_code' | 'auth_signin_code' | 'auth_email_change_code' | 'auth_recovery_code' | 'auth_reauth_code';

export const SUPABASE_TEMPLATE_SLOTS: Readonly<Record<AuthCodeTemplateKey, SupabaseAuthTemplateSlot>> = {
  auth_signup_code: 'confirmation',
  auth_signin_code: 'magic_link',
  auth_email_change_code: 'email_change',
  auth_recovery_code: 'recovery',
  auth_reauth_code: 'reauthentication',
};

interface AuthTemplateCopy {
  subject: string;
  heading: string;
  /** Plain-text lead paragraph; may contain Go template fields (left unescaped on purpose). */
  lead: string;
  preheader: string;
}

const COPY: Readonly<Record<AuthCodeTemplateKey, AuthTemplateCopy>> = {
  auth_signup_code: {
    subject: 'Your HunchLabs sign-up code',
    heading: 'Finish creating your account',
    lead: 'Enter this code on the HunchLabs page where you started signing up.',
    preheader: 'Your 6-digit code expires in 10 minutes.',
  },
  auth_signin_code: {
    subject: 'Your HunchLabs sign-in code',
    heading: 'Sign in to HunchLabs',
    lead: 'Enter this code on the HunchLabs page where you asked to sign in.',
    preheader: 'Your 6-digit code expires in 10 minutes.',
  },
  auth_email_change_code: {
    subject: 'Confirm your new HunchLabs e-mail address',
    heading: 'Confirm the e-mail change',
    lead: 'You asked to change the e-mail address on your HunchLabs account to {{ .NewEmail }}. Enter this code to confirm.',
    preheader: 'Your 6-digit code expires in 10 minutes.',
  },
  auth_recovery_code: {
    subject: 'Your HunchLabs account recovery code',
    heading: 'Get back into your account',
    lead: 'Enter this code on the HunchLabs recovery page to sign in and choose a new password.',
    preheader: 'Your 6-digit code expires in 10 minutes.',
  },
  auth_reauth_code: {
    subject: 'Confirm it’s you',
    heading: 'Confirm it’s you',
    lead: 'Enter this code to confirm a sensitive change on your HunchLabs account.',
    preheader: 'Your 6-digit code expires in 10 minutes.',
  },
};

const SAFETY =
  'The code expires in 10 minutes. Never share it: HunchLabs staff will never ask for it. If you did not ask for this code, you can ignore this e-mail; nothing changes without it.';

/** Go-template fields Supabase fills in; kept verbatim (never HTML-escaped). */
const TOKEN_FIELD = '{{ .Token }}';
const SITE_URL_FIELD = '{{ .SiteURL }}';

export interface SupabaseAuthTemplate {
  key: AuthCodeTemplateKey;
  slot: SupabaseAuthTemplateSlot;
  subject: string;
  /** Go template (HTML) for `content_path`. */
  html: string;
}

/** Escapes copy but keeps `{{ .Field }}` placeholders intact. */
function escapeKeepingFields(value: string): string {
  return value
    .split(/(\{\{\s*\.[A-Za-z]+\s*\}\})/)
    .map((part) => (/^\{\{\s*\.[A-Za-z]+\s*\}\}$/.test(part) ? part : escapeHtml(part)))
    .join('');
}

export function supabaseAuthTemplate(key: AuthCodeTemplateKey): SupabaseAuthTemplate {
  const copy = COPY[key];
  const body = [
    `<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(copy.heading)}</h1>`,
    `<p style="margin:0">${escapeKeepingFields(copy.lead)}</p>`,
    codeBlockHtml(TOKEN_FIELD),
    `<p style="margin:0;color:#52525b;font-size:13px">${escapeHtml(SAFETY)}</p>`,
  ].join('\n');
  return {
    key,
    slot: SUPABASE_TEMPLATE_SLOTS[key],
    subject: copy.subject,
    html: htmlLayout(copy.subject, body, { legalBaseUrl: SITE_URL_FIELD, preheader: copy.preheader }),
  };
}

export const AUTH_CODE_TEMPLATE_KEYS = Object.keys(COPY) as AuthCodeTemplateKey[];

/** Preview with a sample code (local tooling and tests), substituting the Go fields. */
export function renderAuthCodePreview(key: AuthCodeTemplateKey, vars: { code: string; siteUrl: string; newEmail?: string }) {
  const template = supabaseAuthTemplate(key);
  const fill = (value: string) =>
    value
      .replaceAll(TOKEN_FIELD, escapeHtml(vars.code))
      .replaceAll(SITE_URL_FIELD, escapeHtml(vars.siteUrl.replace(/\/+$/, '')))
      .replaceAll('{{ .NewEmail }}', escapeHtml(vars.newEmail ?? 'your new address'));
  const copy = COPY[key];
  const text = [
    copy.heading,
    '',
    copy.lead.replaceAll('{{ .NewEmail }}', vars.newEmail ?? 'your new address'),
    '',
    `Code: ${vars.code}`,
    '',
    SAFETY,
  ].join('\n');
  return { subject: template.subject, html: fill(template.html), text };
}
