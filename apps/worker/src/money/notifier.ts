import { type MoneyLogger, maskPhone, type NotificationMessage, type NotificationPort } from '@hunchlabs/money';

import type { EmailTransport } from '../jobs/team-invitation-email/email-transport.js';

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Plain-text body → minimal HTML (paragraphs, no remote assets). */
export function notificationHtml(body: string): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5">${paragraphs}</body></html>`;
}

/**
 * Buyer notifications: e-mail through the worker's e-mail transport (Mailpit locally, Resend in
 * hosted envs, in-memory for `EMAIL_PROVIDER=mock`). There is no SMS adapter yet (MSG91 is
 * deferred): SMS messages are logged with the number masked and not delivered.
 */
export class WorkerNotificationPort implements NotificationPort {
  constructor(
    private readonly email: EmailTransport,
    private readonly logger: MoneyLogger,
  ) {}

  async send(message: NotificationMessage): Promise<{ providerMessageId: string }> {
    if (message.channel === 'EMAIL') {
      const { messageId } = await this.email.send({
        to: message.to,
        subject: message.subject ?? 'Your HunchLabs pre-order',
        text: message.body,
        html: notificationHtml(message.body),
        idempotencyKey: message.dedupeKey,
      });
      return { providerMessageId: messageId };
    }
    this.logger.warn('sms notification not delivered (no SMS adapter configured)', { to: maskPhone(message.to), template: message.template });
    return { providerMessageId: `sms-not-sent:${message.dedupeKey}` };
  }
}
