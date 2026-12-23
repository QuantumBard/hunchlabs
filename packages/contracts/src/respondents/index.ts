import { z } from 'zod';

export const participationStatusSchema = z.enum([
  'INVITED',
  'OPENED',
  'SCREENING',
  'ELIGIBLE',
  'IN_PROGRESS',
  'SUBMITTED',
  'ACCEPTED',
  'REJECTED',
  'FLAGGED',
  'EXPIRED',
]);
export type ParticipationStatus = z.infer<typeof participationStatusSchema>;

export const incentiveStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'PROCESSING',
  'PAID',
  'FAILED',
  'REVERSED',
]);
export type IncentiveStatus = z.infer<typeof incentiveStatusSchema>;

export const captureConsentSchema = z.object({
  purpose: z.string().min(1).max(120),
  noticeVersion: z.string().min(1).max(64),
});
export type CaptureConsentInput = z.infer<typeof captureConsentSchema>;
