import { dispatchBuyerNotification, type MoneyDb, type NotificationPort } from '@hunchlabs/money';
import type { Job } from 'bullmq';

import type { OutboxJobData } from '../../queues.js';

export interface NotificationDispatchDeps {
  db: MoneyDb;
  port: NotificationPort;
  now?: () => Date;
}

/**
 * `notification-dispatch`: buyer e-mail/SMS for pre-order events (confirmed, refund started /
 * done / failed, shipped, delivered, delay response due). Re-reads the outbox row; one message
 * per (event, channel) — a retried job never sends twice, a failed send is retried by BullMQ.
 */
export function createNotificationDispatchProcessor(deps: NotificationDispatchDeps) {
  const now = deps.now ?? (() => new Date());
  return async function processNotificationDispatch(job: Pick<Job<OutboxJobData>, 'data'>): Promise<{ sent: number; skipped: number }> {
    const event = await deps.db.outboxEvent.findUnique({ where: { id: job.data.eventId }, select: { id: true, eventType: true, payload: true } });
    if (!event) return { sent: 0, skipped: 1 };
    const payload = event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload) ? (event.payload as Record<string, unknown>) : {};
    return dispatchBuyerNotification(deps.db, deps.port, { id: event.id, eventType: event.eventType, payload }, now());
  };
}
