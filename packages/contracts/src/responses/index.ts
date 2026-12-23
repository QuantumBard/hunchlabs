import { z } from 'zod';

export const answerEntrySchema = z.object({
  questionKey: z.string().min(1).max(64),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
});

export const submitResponseSchema = z.object({
  campaignVersionId: z.string().uuid(),
  answers: z.array(answerEntrySchema).min(1),
  clientSubmissionId: z.string().uuid(),
});
export type SubmitResponseInput = z.infer<typeof submitResponseSchema>;
