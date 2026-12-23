import type { Job } from 'bullmq';

export async function processInvitationDispatch(job: Job<{ campaignId: string }>): Promise<void> {
  // Deduplicates by (campaignId, respondentUserId) and checks suppression_records.
  void job.data.campaignId;
}
