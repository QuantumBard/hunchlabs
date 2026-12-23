import { z } from 'zod';

export const reportStatusSchema = z.enum([
  'QUEUED',
  'GENERATING',
  'READY',
  'FAILED',
  'SUPERSEDED',
]);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const requestExportSchema = z.object({
  format: z.enum(['CSV', 'PDF']),
});
export type RequestExportInput = z.infer<typeof requestExportSchema>;
