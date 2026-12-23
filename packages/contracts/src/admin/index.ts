import { z } from 'zod';

export const moderationDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REQUEST_CHANGES', 'REJECT']),
  founderVisibleNotes: z.string().max(2000).optional(),
  internalNotesRestricted: z.string().max(2000).optional(),
});
export type ModerationDecisionInput = z.infer<typeof moderationDecisionSchema>;
