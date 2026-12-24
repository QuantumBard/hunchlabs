import { type AuthCodeTemplateKey, AUTH_CODE_TEMPLATE_KEYS, renderAuthCodePreview } from './auth-templates.js';
import { type RenderedEmail, renderTransactionalTemplate, type TransactionalTemplateKey } from './templates.js';

export * from './auth-templates.js';
export * from './layout.js';
export * from './templates.js';

/** Every template key: transactional e-mails sent by the worker plus the Supabase Auth code mails. */
export type EmailTemplateKey = TransactionalTemplateKey | AuthCodeTemplateKey;

/**
 * Renders a template to `{ subject, text, html }`. Values are escaped; URLs must be http(s).
 * Auth code keys render a preview (Supabase sends the real ones from the exported templates):
 * pass `code`, `siteUrl` (or `appBaseUrl`) and, for e-mail change, `newEmail`.
 */
export function renderEmailTemplate(key: EmailTemplateKey, vars: Record<string, string | undefined>): RenderedEmail {
  if ((AUTH_CODE_TEMPLATE_KEYS as readonly string[]).includes(key)) {
    return renderAuthCodePreview(key as AuthCodeTemplateKey, {
      code: vars.code ?? '000000',
      siteUrl: vars.siteUrl ?? vars.appBaseUrl ?? 'http://localhost:3000',
      ...(vars.newEmail ? { newEmail: vars.newEmail } : {}),
    });
  }
  return renderTransactionalTemplate(key as TransactionalTemplateKey, vars);
}
