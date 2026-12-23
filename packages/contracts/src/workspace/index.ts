import { z } from 'zod';

export const organisationRoleSchema = z.enum([
  'OWNER',
  'ADMIN',
  'RESEARCHER',
  'ANALYST',
  'VIEWER',
]);
export type OrganisationRole = z.infer<typeof organisationRoleSchema>;

export const platformRoleSchema = z.enum([
  'MODERATOR',
  'SUPPORT',
  'FINANCE',
  'SUPER_ADMIN',
]);
export type PlatformRole = z.infer<typeof platformRoleSchema>;

export const organisationTypeSchema = z.enum([
  'STARTUP',
  'D2C_BRAND',
  'AGENCY',
  'ENTERPRISE',
  'INDIVIDUAL',
]);

export const createOrganisationSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only'),
  organisationType: organisationTypeSchema.default('STARTUP'),
  website: z.string().url().optional(),
});

export type CreateOrganisationInput = z.infer<typeof createOrganisationSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: organisationRoleSchema.exclude(['OWNER']),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const organisationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  organisationType: organisationTypeSchema,
  verificationStatus: z.string(),
  createdAt: z.string().datetime(),
});

export type OrganisationDto = z.infer<typeof organisationSchema>;
