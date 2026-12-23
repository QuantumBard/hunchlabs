import { z } from 'zod';

export const projectStageSchema = z.enum(['IDEA', 'PROTOTYPE', 'MVP', 'LAUNCHED', 'GROWTH']);
export const projectStatusSchema = z.enum(['ACTIVE', 'ARCHIVED']);

export const createProjectSchema = z.object({
  name: z.string().min(2).max(140),
  categoryId: z.string().uuid().optional(),
  stage: projectStageSchema.default('IDEA'),
  targetCustomer: z.string().min(2).max(300).optional(),
  problemStatement: z.string().min(2).max(1000).optional(),
  hypothesis: z.string().min(2).max(1000).optional(),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = createProjectSchema.partial();
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const projectSchema = z.object({
  id: z.string().uuid(),
  organisationId: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  categoryId: z.string().uuid().nullable(),
  stage: projectStageSchema,
  status: projectStatusSchema,
  targetCustomer: z.string().nullable(),
  problemStatement: z.string().nullable(),
  hypothesis: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ProjectDto = z.infer<typeof projectSchema>;
