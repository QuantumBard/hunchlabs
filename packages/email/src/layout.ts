/**
 * Shared e-mail layout: plain, inline-styled HTML (no remote images, no tracking pixels) and a
 * matching text part. Copy rules: the public name of the funding mechanism is "Batch goal"; no
 * investment, returns, escrow or guarantee language.
 */

export interface LayoutOptions {
  /** Hidden preview line shown by mail clients next to the subject. */
  preheader?: string | undefined;
  /** Base for the legal footer links (APP_BASE_URL, or `{{ .SiteURL }}` in Supabase templates). */
  legalBaseUrl: string;
  /** Why the recipient got this e-mail (footer). */
  footerNote?: string | undefined;
}

const DEFAULT_FOOTER_NOTE = 'You received this e-mail because of an action on your HunchLabs account.';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/** Only absolute http(s) links without quotes, brackets or whitespace reach a template; anything else becomes `#`. */
export function safeUrl(value: string | undefined): string {
  if (!value) return '#';
  return /^https?:\/\/[^\s"'<>`]+$/i.test(value) ? value : '#';
}

export function legalLinks(base: string): { terms: string; privacy: string; grievance: string } {
  const root = base.replace(/\/+$/, '');
  return { terms: `${root}/legal#terms`, privacy: `${root}/legal#privacy`, grievance: `${root}/legal#grievance` };
}

export function htmlLayout(title: string, bodyHtml: string, options: LayoutOptions): string {
  const links = legalLinks(options.legalBaseUrl);
  const preheader = options.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(options.preheader)}</div>`
    : '';
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)}</title></head>`,
    '<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#18181b">',
    preheader,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0">',
    '<tr><td align="center">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">',
    '<tr><td style="font-size:18px;font-weight:700;letter-spacing:-0.01em;padding-bottom:24px">HunchLabs</td></tr>',
    `<tr><td style="font-size:15px;line-height:1.6">${bodyHtml}</td></tr>`,
    '</table>',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">',
    '<tr><td style="font-size:12px;line-height:1.5;color:#71717a;padding:16px 8px;text-align:center">',
    `${escapeHtml(options.footerNote ?? DEFAULT_FOOTER_NOTE)}<br>`,
    `<a href="${escapeHtml(links.terms)}" style="color:#71717a">Terms</a> · <a href="${escapeHtml(links.privacy)}" style="color:#71717a">Privacy</a> · <a href="${escapeHtml(links.grievance)}" style="color:#71717a">Grievance officer</a>`,
    '</td></tr></table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('\n');
}

export function textLayout(bodyText: string, options: LayoutOptions): string {
  const links = legalLinks(options.legalBaseUrl);
  return [
    'HunchLabs',
    '',
    bodyText.trim(),
    '',
    '--',
    options.footerNote ?? DEFAULT_FOOTER_NOTE,
    `Terms: ${links.terms}`,
    `Privacy: ${links.privacy}`,
    `Grievance officer: ${links.grievance}`,
  ].join('\n');
}

/** Big, copy-friendly code block (the code itself is passed through as-is: digits or a Go template). */
export function codeBlockHtml(code: string): string {
  return `<p style="margin:24px 0;font-size:32px;font-weight:700;letter-spacing:0.3em;font-family:'SFMono-Regular',Menlo,Consolas,monospace">${code}</p>`;
}

export function buttonHtml(label: string, href: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(label)}</a></p>`;
}

/** `24 Dec 2026, 4:30 pm IST`. Invalid input is returned unchanged. */
export function formatIstDateTime(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatted} IST`;
}
