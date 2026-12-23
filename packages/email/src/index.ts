export type EmailTemplateKey =
  | 'workspace_invitation'
  | 'campaign_approved'
  | 'report_ready'
  | 'study_invitation';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function renderEmailTemplate(
  key: EmailTemplateKey,
  vars: Record<string, string>,
): RenderedEmail {
  switch (key) {
    case 'workspace_invitation':
      return {
        subject: `You are invited to ${vars.organisationName ?? 'a HunchLabs seller workspace'}`,
        text: `Join the seller workspace to manage pre-order batches and Assured Batch Capital targets: ${vars.inviteUrl ?? ''}`,
        html: `<p>Join <strong>${vars.organisationName ?? 'HunchLabs'}</strong> to manage pre-order batches and whole-order dispatch: <a href="${vars.inviteUrl ?? '#'}">Accept invitation</a></p>`,
      };
    case 'campaign_approved':
      return {
        subject: `Pre-order batch approved: ${vars.campaignName ?? 'Your batch'}`,
        text: `Your pre-order batch and Assured Batch Capital threshold are approved and ready to open.`,
        html: `<p>Your pre-order batch <strong>${vars.campaignName ?? ''}</strong> is approved and ready to accept buyer pre-orders.</p>`,
      };
    case 'report_ready':
      return {
        subject: `Batch dispatch & capital ledger ready: ${vars.campaignName ?? 'Your batch'}`,
        text: `Your HunchLabs Assured Batch Capital & whole-order dispatch report is ready to review.`,
        html: `<p>Your HunchLabs Assured Batch Capital &amp; whole-order dispatch report for <strong>${vars.campaignName ?? ''}</strong> is ready.</p>`,
      };
    case 'study_invitation':
      return {
        subject: `Pre-order batch now open on HunchLabs`,
        text: `Reserve your unit in this whole-order batch (${vars.estimatedMinutes ?? '2'} min checkout): ${vars.studyUrl ?? ''}`,
        html: `<p>Reserve your unit in this escrow-backed whole-order batch (${vars.estimatedMinutes ?? '2'} min checkout). <a href="${vars.studyUrl ?? '#'}">View batch details</a></p>`,
      };
  }
}
