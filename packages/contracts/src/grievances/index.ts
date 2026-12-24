import { z } from 'zod';
import { grievanceCategorySchema, grievanceStatusSchema } from '../common/commerce-enums.js';
import { cursorPaginationQuerySchema } from '../common/pagination.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Grievances (Consumer Protection (E-Commerce) Rules 2020, Plan 02 §8.3):
 * ticket number returned immediately, acknowledge within 48 h, resolve within 1 month.
 */
export const GRIEVANCE_SLA = { acknowledgeHours: 48, resolveDays: 30 } as const;

/** Ticket number, e.g. "HL-GR-26-000045". */
export const grievanceTicketNumberSchema = z.string().regex(/^HL-GR-\d{2}-\d{6,}$/, 'Ticket like HL-GR-26-000045');

/** `POST /me/grievances` (buyer). */
export const createGrievanceSchema = z
  .object({
    category: grievanceCategorySchema,
    preorderId: uuidSchema.optional(),
    batchId: uuidSchema.optional(),
    subject: z.string().trim().min(5).max(120),
    description: z.string().trim().min(20).max(5_000),
    evidenceAssetIds: z.array(uuidSchema).max(10).default([]),
  })
  .strict()
  .refine((v) => v.category === 'LISTING_CONCERN' || v.category === 'OTHER' || v.preorderId !== undefined, {
    message: 'Order-related grievances need a preorderId',
    path: ['preorderId'],
  });
export type CreateGrievanceInput = z.infer<typeof createGrievanceSchema>;

export const grievanceMessageSchema = z.object({
  id: uuidSchema,
  authorRole: z.enum(['BUYER', 'SELLER', 'PLATFORM']),
  body: z.string(),
  evidenceAssetIds: z.array(uuidSchema),
  createdAt: isoDateTimeSchema,
});
export type GrievanceMessageDto = z.infer<typeof grievanceMessageSchema>;

export const grievanceSchema = z.object({
  id: uuidSchema,
  ticketNumber: grievanceTicketNumberSchema,
  category: grievanceCategorySchema,
  status: grievanceStatusSchema,
  subject: z.string(),
  preorderId: uuidSchema.nullable(),
  batchId: uuidSchema.nullable(),
  organisationId: uuidSchema.nullable(),
  acknowledgeBy: isoDateTimeSchema,
  resolveBy: isoDateTimeSchema,
  acknowledgedAt: isoDateTimeSchema.nullable(),
  resolvedAt: isoDateTimeSchema.nullable(),
  resolution: z.string().nullable(),
  refundId: uuidSchema.nullable(),
  messages: z.array(grievanceMessageSchema),
  createdAt: isoDateTimeSchema,
});
export type GrievanceDto = z.infer<typeof grievanceSchema>;

export const grievanceListQuerySchema = cursorPaginationQuerySchema.extend({
  status: grievanceStatusSchema.optional(),
  category: grievanceCategorySchema.optional(),
});
export type GrievanceListQuery = z.infer<typeof grievanceListQuerySchema>;

/** `POST /grievances/:id/responses` (seller, `grievance:respond`) and buyer follow-ups. */
export const grievanceResponseSchema = z
  .object({
    body: z.string().trim().min(5).max(5_000),
    evidenceAssetIds: z.array(uuidSchema).max(10).default([]),
  })
  .strict();
export type GrievanceResponseInput = z.infer<typeof grievanceResponseSchema>;

/** Admin resolution (grievance officer). A refund remedy creates a `Refund(GRIEVANCE_UPHELD)`. */
export const resolveGrievanceSchema = z
  .object({
    resolution: z.string().trim().min(10).max(2_000),
    remedy: z.enum(['NONE', 'REFUND_FULL', 'REFUND_PARTIAL', 'REPLACEMENT', 'OTHER']),
    refundAmountMinor: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => v.remedy !== 'REFUND_PARTIAL' || v.refundAmountMinor !== undefined, {
    message: 'refundAmountMinor is required for a partial refund',
    path: ['refundAmountMinor'],
  });
export type ResolveGrievanceInput = z.infer<typeof resolveGrievanceSchema>;

/** `POST /admin/grievances/:grievanceId/acknowledge`: the acknowledgement message the buyer receives. */
export const acknowledgeGrievanceSchema = z
  .object({ body: z.string().trim().min(5).max(5_000).default('We have received your issue and are looking into it.') })
  .strict();
export type AcknowledgeGrievanceInput = z.input<typeof acknowledgeGrievanceSchema>;
