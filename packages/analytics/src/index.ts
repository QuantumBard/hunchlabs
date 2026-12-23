/**
 * Privacy-safe analytics event taxonomy.
 * Never send raw respondent answers, contact details, or PII to analytics.
 */
export type AnalyticsEvent =
  | { name: 'workspace.created'; properties: { organisationId: string; source: string } }
  | { name: 'project.created'; properties: { organisationId: string; projectId: string } }
  | { name: 'campaign.draft_created'; properties: { campaignId: string; objective: string } }
  | { name: 'campaign.submitted'; properties: { campaignId: string; sampleTarget: number } }
  | { name: 'campaign.launched'; properties: { campaignId: string; recruitmentSource: string } }
  | { name: 'response.submitted'; properties: { campaignId: string; durationBucket: string } }
  | { name: 'report.ready'; properties: { campaignId: string; reportVersion: number } }
  | { name: 'billing.checkout_succeeded'; properties: { organisationId: string; currency: string } };

export interface AnalyticsTracker {
  track(event: AnalyticsEvent): Promise<void>;
}
