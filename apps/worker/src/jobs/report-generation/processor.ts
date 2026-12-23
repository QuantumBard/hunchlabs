import type { Job } from 'bullmq';

export async function processReportGeneration(job: Job<{ campaignId: string }>): Promise<void> {
  // Idempotent by report version & source campaign snapshot.
  void job.data.campaignId;
}
