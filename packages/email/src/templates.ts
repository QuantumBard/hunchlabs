import { buttonHtml, escapeHtml, formatIstDateTime, htmlLayout, safeUrl, textLayout } from './layout.js';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Transactional e-mails sent by the worker (Plan 01 §5.3, §8.2; Agent 2 adds commerce keys). */
export type TransactionalTemplateKey =
  | 'workspace_invitation'
  | 'security_notice'
  | 'account_deletion_scheduled'
  | 'data_export_ready'
  /** @deprecated research-era key kept for compatibility; Agent 2 renames commerce e-mails. */
  | 'campaign_approved'
  /** @deprecated research-era key kept for compatibility. */
  | 'report_ready'
  /** @deprecated research-era key kept for compatibility. */
  | 'study_invitation';

type Vars = Record<string, string | undefined>;

const paragraph = (text: string) => `<p style="margin:0 0 12px">${escapeHtml(text)}</p>`;
const muted = (text: string) => `<p style="margin:12px 0 0;color:#52525b;font-size:13px">${escapeHtml(text)}</p>`;
const base = (vars: Vars) => (vars.appBaseUrl ?? 'http://localhost:3000').replace(/\/+$/, '');

function compose(subject: string, parts: { html: string[]; text: string[]; preheader?: string; footerNote?: string }, vars: Vars): RenderedEmail {
  const options = { legalBaseUrl: base(vars), preheader: parts.preheader, footerNote: parts.footerNote };
  return { subject, html: htmlLayout(subject, parts.html.join('\n'), options), text: textLayout(parts.text.join('\n'), options) };
}

/**
 * `workspace_invitation`: organisationName, roleLabel, acceptUrl, expiresAt (ISO), inviterName?,
 * appBaseUrl. The accept URL carries the invitation token; it is never logged.
 */
function workspaceInvitation(vars: Vars): RenderedEmail {
  const organisation = vars.organisationName ?? 'a HunchLabs seller workspace';
  const inviter = vars.inviterName?.trim() || 'A teammate';
  const role = vars.roleLabel ?? 'team member';
  const acceptUrl = safeUrl(vars.acceptUrl);
  const expires = formatIstDateTime(vars.expiresAt);
  const subject = `${inviter} invited you to ${organisation} on HunchLabs`;
  return compose(
    subject,
    {
      preheader: `Join ${organisation} as ${role}.`,
      footerNote: 'You received this e-mail because someone invited this address to a HunchLabs seller workspace.',
      html: [
        paragraph(`${inviter} invited you to join ${organisation} on HunchLabs as ${role}.`),
        paragraph('Sign in or create your account with this e-mail address to accept.'),
        buttonHtml('Accept invitation', acceptUrl),
        muted(`${expires ? `The invitation expires on ${expires}. ` : ''}If you were not expecting it, you can ignore this e-mail.`),
      ],
      text: [
        `${inviter} invited you to join ${organisation} on HunchLabs as ${role}.`,
        '',
        'Sign in or create your account with this e-mail address to accept:',
        acceptUrl,
        '',
        `${expires ? `The invitation expires on ${expires}. ` : ''}If you were not expecting it, you can ignore this e-mail.`,
      ],
    },
    vars,
  );
}

/** `security_notice`: headline, detail?, occurredAt? (ISO), appBaseUrl. */
function securityNotice(vars: Vars): RenderedEmail {
  const headline = vars.headline ?? 'A security setting on your account changed';
  const when = formatIstDateTime(vars.occurredAt);
  const securityUrl = `${base(vars)}/account/security`;
  return compose(
    `Security notice: ${headline}`,
    {
      preheader: headline,
      html: [
        paragraph(`${headline}${when ? ` (${when})` : ''}.`),
        ...(vars.detail ? [paragraph(vars.detail)] : []),
        paragraph('If this was you, there is nothing to do. If it was not, review your sign-in methods and sign out of other devices now.'),
        buttonHtml('Review account security', securityUrl),
      ],
      text: [
        `${headline}${when ? ` (${when})` : ''}.`,
        ...(vars.detail ? ['', vars.detail] : []),
        '',
        'If this was you, there is nothing to do. If it was not, review your sign-in methods and sign out of other devices now:',
        securityUrl,
      ],
    },
    vars,
  );
}

/** `account_deletion_scheduled`: scheduledFor (ISO), appBaseUrl. */
function accountDeletionScheduled(vars: Vars): RenderedEmail {
  const when = formatIstDateTime(vars.scheduledFor) || 'in 14 days';
  const privacyUrl = `${base(vars)}/account/privacy`;
  const retained = 'Records the law requires us to keep, such as tax invoices and payment records, are kept for the required period and then deleted.';
  return compose(
    'Your HunchLabs account is scheduled for deletion',
    {
      preheader: `You can cancel until ${when}.`,
      html: [
        paragraph(`We received your request to delete your HunchLabs account. It will be deleted on ${when}.`),
        paragraph('Changed your mind? Cancel the request before then from your privacy settings.'),
        buttonHtml('Cancel deletion', privacyUrl),
        muted(retained),
      ],
      text: [
        `We received your request to delete your HunchLabs account. It will be deleted on ${when}.`,
        '',
        `Changed your mind? Cancel the request before then: ${privacyUrl}`,
        '',
        retained,
      ],
    },
    vars,
  );
}

/** `data_export_ready`: downloadUrl, expiresAt (ISO), appBaseUrl. */
function dataExportReady(vars: Vars): RenderedEmail {
  const downloadUrl = safeUrl(vars.downloadUrl);
  const until = formatIstDateTime(vars.expiresAt);
  return compose(
    'Your HunchLabs data export is ready',
    {
      preheader: 'Download it within 24 hours.',
      html: [
        paragraph('The copy of your HunchLabs data you asked for is ready.'),
        buttonHtml('Download your data', downloadUrl),
        muted(`${until ? `The link works until ${until}. ` : 'The link works for 24 hours. '}If you did not ask for an export, review your account security.`),
      ],
      text: [
        'The copy of your HunchLabs data you asked for is ready:',
        downloadUrl,
        '',
        `${until ? `The link works until ${until}. ` : 'The link works for 24 hours. '}If you did not ask for an export, review your account security.`,
      ],
    },
    vars,
  );
}

function legacy(subject: string, line: string, vars: Vars): RenderedEmail {
  return compose(subject, { html: [paragraph(line)], text: [line] }, vars);
}

export function renderTransactionalTemplate(key: TransactionalTemplateKey, vars: Vars): RenderedEmail {
  switch (key) {
    case 'workspace_invitation':
      return workspaceInvitation(vars);
    case 'security_notice':
      return securityNotice(vars);
    case 'account_deletion_scheduled':
      return accountDeletionScheduled(vars);
    case 'data_export_ready':
      return dataExportReady(vars);
    case 'campaign_approved':
      return legacy(
        `Batch approved: ${vars.campaignName ?? 'your batch'}`,
        `Your batch ${vars.campaignName ?? ''} is approved and ready to open for pre-orders.`.replace(/\s+/g, ' '),
        vars,
      );
    case 'report_ready':
      return legacy(
        `Batch report ready: ${vars.campaignName ?? 'your batch'}`,
        `The report for ${vars.campaignName ?? 'your batch'} is ready in your workspace.`,
        vars,
      );
    case 'study_invitation':
      return legacy(
        'A batch is open for pre-orders on HunchLabs',
        `Pre-order now at the batch price: ${safeUrl(vars.studyUrl)}. If the batch goal is not met, you get an automatic full refund, started within 24 hours.`,
        vars,
      );
  }
}
