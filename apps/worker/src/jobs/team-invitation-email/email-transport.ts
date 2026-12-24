import { randomUUID } from 'node:crypto';
import { connect, type Socket } from 'node:net';

import type { WorkerEnv } from '@hunchlabs/config';

/** One rendered e-mail to one recipient. `idempotencyKey` lets providers drop duplicates. */
export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}

export interface EmailTransport {
  readonly name: 'mock' | 'smtp' | 'resend';
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
}

/** `m***@example.com` for logs (addresses never reach logs unmasked). */
export function maskAddress(address: string): string {
  const [local, domain] = address.split('@');
  return local && domain ? `${local.charAt(0)}***@${domain}` : '***';
}

/** Tests and `EMAIL_PROVIDER=mock`: keeps the last 100 messages in memory. */
export class MockEmailTransport implements EmailTransport {
  readonly name = 'mock' as const;
  readonly sent: OutgoingEmail[] = [];

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    this.sent.push(email);
    if (this.sent.length > 100) this.sent.shift();
    return { messageId: `mock_${randomUUID()}` };
  }
}

/**
 * Minimal SMTP client for the local mail catcher (Mailpit, `EMAIL_PROVIDER=mailpit`): plain SMTP,
 * no AUTH/TLS, one message per connection. Not for production relays (those use Resend).
 */
export class SmtpEmailTransport implements EmailTransport {
  readonly name = 'smtp' as const;

  constructor(private readonly options: { host: string; port: number; from: string; timeoutMs?: number; connectFn?: (port: number, host: string) => Socket }) {}

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    const fromAddress = extractAddress(this.options.from);
    const messageId = `<${randomUUID()}@hunchlabs.local>`;
    const socket = (this.options.connectFn ?? ((port, host) => connect(port, host)))(this.options.port, this.options.host);
    socket.setTimeout(this.options.timeoutMs ?? 10_000);
    const reader = smtpReader(socket);
    try {
      await reader.expect(220);
      socket.write('EHLO hunchlabs-worker\r\n');
      await reader.expect(250);
      socket.write(`MAIL FROM:<${fromAddress}>\r\n`);
      await reader.expect(250);
      socket.write(`RCPT TO:<${extractAddress(email.to)}>\r\n`);
      await reader.expect(250, 251);
      socket.write('DATA\r\n');
      await reader.expect(354);
      socket.write(`${buildMime({ ...email, from: this.options.from, messageId })}\r\n.\r\n`);
      await reader.expect(250);
      socket.write('QUIT\r\n');
      return { messageId };
    } finally {
      socket.end();
    }
  }
}

/** Resend HTTP API (`EMAIL_PROVIDER=resend`). Written against the documented API; never called in tests. */
export class ResendEmailTransport implements EmailTransport {
  readonly name = 'resend' as const;

  constructor(
    private readonly options: { apiKey: string; from: string; timeoutMs?: number },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    const response = await this.fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': email.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({ from: this.options.from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
    });
    if (!response.ok) throw new Error(`Resend responded ${response.status}`);
    const body = (await response.json()) as { id?: string };
    return { messageId: body.id ?? 'resend' };
  }
}

export function createEmailTransport(env: Pick<WorkerEnv, 'EMAIL_PROVIDER' | 'SMTP_HOST' | 'SMTP_PORT' | 'RESEND_API_KEY' | 'EMAIL_FROM'>): EmailTransport {
  if (env.EMAIL_PROVIDER === 'resend') {
    if (!env.RESEND_API_KEY) throw new Error('EMAIL_PROVIDER=resend needs RESEND_API_KEY');
    return new ResendEmailTransport({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM });
  }
  if (env.EMAIL_PROVIDER === 'mailpit') return new SmtpEmailTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, from: env.EMAIL_FROM });
  return new MockEmailTransport();
}

function extractAddress(value: string): string {
  const match = /<([^>]+)>/.exec(value);
  const address = (match ? match[1]! : value).trim();
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(address)) throw new Error('Invalid e-mail address');
  return address;
}

function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function base64Lines(value: string): string {
  return (Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g) ?? []).join('\r\n');
}

export function buildMime(email: OutgoingEmail & { from: string; messageId: string; date?: Date }): string {
  const boundary = `hl_${randomUUID().replace(/-/g, '')}`;
  const lines = [
    `From: ${email.from}`,
    `To: ${extractAddress(email.to)}`,
    `Subject: ${encodeHeader(email.subject)}`,
    `Date: ${(email.date ?? new Date()).toUTCString()}`,
    `Message-ID: ${email.messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(email.text),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(email.html),
    `--${boundary}--`,
  ];
  return lines.join('\r\n');
}

/** Reads SMTP replies (multi-line `250-…` until `250 …`) and checks the status code. */
function smtpReader(socket: Socket) {
  let buffer = '';
  const waiters: Array<{ resolve: (reply: string) => void; reject: (error: Error) => void }> = [];
  let failure: Error | null = null;

  const drain = () => {
    for (;;) {
      // Only complete lines count: the last element is whatever arrived after the final CRLF.
      const lines = buffer.split('\r\n');
      const complete = lines.slice(0, -1);
      const endIndex = complete.findIndex((line) => /^\d{3}(?: |$)/.test(line));
      if (endIndex < 0 || waiters.length === 0) return;
      const reply = complete.slice(0, endIndex + 1).join('\n');
      buffer = lines.slice(endIndex + 1).join('\r\n');
      waiters.shift()!.resolve(reply);
    }
  };
  const fail = (error: Error) => {
    failure = error;
    while (waiters.length > 0) waiters.shift()!.reject(error);
  };
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    drain();
  });
  socket.on('error', (error) => fail(error));
  socket.on('timeout', () => {
    fail(new Error('SMTP timeout'));
    socket.destroy();
  });
  socket.on('close', () => fail(new Error('SMTP connection closed')));

  return {
    expect(...codes: number[]): Promise<string> {
      if (failure) return Promise.reject(failure);
      return new Promise<string>((resolve, reject) => {
        waiters.push({
          resolve: (reply) => {
            const code = Number(reply.slice(0, 3));
            if (codes.includes(code)) resolve(reply);
            else reject(new Error(`SMTP replied ${code}`));
          },
          reject,
        });
        drain();
      });
    },
  };
}
