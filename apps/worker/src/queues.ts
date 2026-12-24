/** BullMQ queues for the pre-order platform (Plan 02 §14). */
export const WORKER_QUEUES = {
  /** Outbox events fanned out to e-mail / SMS / WhatsApp notifications. */
  NOTIFICATION_DISPATCH: 'notification-dispatch',
  /** Batch funding evaluation at deadline / grace end (Plan 02 §3.4). */
  FUNDING_EVALUATION: 'funding-evaluation',
  REFUND_EXECUTION: 'refund-execution',
  PAYOUT_RELEASE: 'payout-release',
  PAYMENT_RECONCILIATION: 'payment-reconciliation',
  EXPORT_GENERATION: 'export-generation',
  RETENTION_DELETION: 'retention-deletion',
  /** `invitation.created` / `invitation.resent` → workspace invitation e-mail (Plan 01 §5.3). */
  TEAM_INVITATION_EMAIL: 'team-invitation-email',
  /** Minute tick: open SCHEDULED batches, cutoff reminders, progress milestones (Plan 02 §11.7). */
  BATCH_SCHEDULE: 'batch-schedule',
  /** Outbox events the money engine consumes (`user.mfa_removed`, `seller.payout_account_verified`, `batch.cancelled`). */
  MONEY_EVENTS: 'money-events',
  /** Tick: processes stored payment-provider webhooks from the inbox (`payment_events`). */
  PAYMENT_EVENTS: 'payment-events',
  /** Tick: holding-bound watchdog, deemed delivery, delivery completion, delay defaults, grievance SLAs. */
  MONEY_MAINTENANCE: 'money-maintenance',
} as const;

export type WorkerQueue = (typeof WORKER_QUEUES)[keyof typeof WORKER_QUEUES];

/** Job payload for queues fed by the outbox: ids only, the processor re-reads the row. */
export interface OutboxJobData {
  eventId: string;
  eventType: string;
}
