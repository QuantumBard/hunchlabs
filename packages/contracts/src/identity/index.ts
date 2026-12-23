import { z } from 'zod';

export const userStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const userSummarySchema = z.object({
  id: z.string().uuid(),
  email: z.string().email().nullable(),
  name: z.string().max(160).nullable(),
  locale: z.string().default('en-IN'),
  status: userStatusSchema,
});

export type UserSummary = z.infer<typeof userSummarySchema>;
