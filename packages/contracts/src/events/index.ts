import { z } from 'zod';

export const outboxEventTypeSchema = z.enum([
  'campaign.submitted',
  'campaign.approved',
  'campaign.launched',
  'invitation.dispatch_requested',
  'notification.send_requested',
  'report.generation_requested',
  'export.generation_requested',
  'payment.succeeded',
  'incentive.payout_requested',
]);
export type OutboxEventType = z.infer<typeof outboxEventTypeSchema>;

export const outboxEventEnvelopeSchema = z.object({
  eventId: z.string().uuid(),
  eventType: outboxEventTypeSchema,
  aggregateType: z.string().min(1),
  aggregateId: z.string().uuid(),
  occurredAt: z.string().datetime(),
  traceId: z.string().optional(),
  payload: z.record(z.unknown()),
});
export type OutboxEventEnvelope = z.infer<typeof outboxEventEnvelopeSchema>;
