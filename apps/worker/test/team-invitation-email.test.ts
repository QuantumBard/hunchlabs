import { createServer, type Server } from 'node:net';

import { renderEmailTemplate, supabaseAuthTemplate, AUTH_CODE_TEMPLATE_KEYS, type EmailTemplateKey } from '@hunchlabs/email';
import { afterEach, describe, expect, it } from 'vitest';

import { buildMime, MockEmailTransport, ResendEmailTransport, SmtpEmailTransport } from '../src/jobs/team-invitation-email/email-transport.js';
import { deriveInvitationToken, invitationTokenKey } from '../src/jobs/team-invitation-email/invitation-token.js';
import { createTeamInvitationEmailProcessor } from '../src/jobs/team-invitation-email/processor.js';

process.env.ENCRYPTION_KEY ??= 'test-encryption-key-test-encryption-key';

/** Same vector as apps/api/test/unit/identity/invitation-token.test.ts. */
const VECTOR = {
  encryptionKey: 'test-encryption-key-test-encryption-key',
  invitationId: '3f0c7d2e-8b1a-4c5d-9e6f-0a1b2c3d4e5f',
  token1: '2Fr6LclX-AzOMUmdxBY1mZ-bsNruqUtsJy7l5hXZjsw',
  token2: '5H4N5I2zvcZIWrzcuOIBoHC_4VWseedP97vAKARZJQU',
};

const BANNED = /assured batch capital|escrow|guarantee|invest|returns|18% gst/i;
const NOW = new Date('2026-12-24T10:00:00Z');

type InvitationRow = {
  id: string;
  emailNormalized: string;
  role: string;
  invitedById: string;
  sendCount: number;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  organisation: { displayName: string; status: string };
};

function fakeDb(invitation: InvitationRow | null, eventType = 'invitation.created') {
  const records = new Set<string>();
  const db = {
    outboxEvent: {
      findUnique: async () => ({ eventType, payload: { invitationId: VECTOR.invitationId, organisationId: 'org', role: 'MANAGER' } }),
    },
    invitation: { findUnique: async () => invitation },
    user: { findUnique: async () => ({ name: 'Meera Rao' }) },
    idempotencyRecord: {
      findUnique: async ({ where }: { where: { actorId_operation_key: { actorId: string; key: string } } }) =>
        records.has(`${where.actorId_operation_key.actorId}:${where.actorId_operation_key.key}`) ? { id: 'r' } : null,
      create: async ({ data }: { data: { actorId: string; key: string } }) => {
        records.add(`${data.actorId}:${data.key}`);
        return data;
      },
    },
  };
  return db as unknown as Parameters<typeof createTeamInvitationEmailProcessor>[0]['db'];
}

const openInvitation = (overrides: Partial<InvitationRow> = {}): InvitationRow => ({
  id: VECTOR.invitationId,
  emailNormalized: 'new.member@korafoods.in',
  role: 'MANAGER',
  invitedById: 'inviter',
  sendCount: 1,
  expiresAt: new Date('2026-12-31T10:00:00Z'),
  acceptedAt: null,
  revokedAt: null,
  organisation: { displayName: 'Kora Foods <Lab>', status: 'ACTIVE' },
  ...overrides,
});

function processorWith(invitation: InvitationRow | null, eventType?: string) {
  const transport = new MockEmailTransport();
  const logs: string[] = [];
  const run = createTeamInvitationEmailProcessor({
    db: fakeDb(invitation, eventType),
    transport,
    encryptionKey: VECTOR.encryptionKey,
    appBaseUrl: 'http://localhost:3000/',
    now: () => NOW,
    log: (message) => logs.push(message),
  });
  return { run, transport, logs };
}

const job = { data: { eventId: '0b9c6c0e-1111-4c5d-9e6f-0a1b2c3d4e5f', eventType: 'invitation.created' } };

describe('team-invitation-email processor', () => {
  it('derives the same link token as the API (pinned vector)', () => {
    const key = invitationTokenKey(VECTOR.encryptionKey);
    expect(deriveInvitationToken(key, VECTOR.invitationId, 1)).toBe(VECTOR.token1);
    expect(deriveInvitationToken(key, VECTOR.invitationId, 2)).toBe(VECTOR.token2);
  });

  it('mails the current link, escaped, without leaking the token or address to logs', async () => {
    const { run, transport, logs } = processorWith(openInvitation());
    await expect(run(job)).resolves.toEqual({ status: 'sent', invitationId: VECTOR.invitationId, sendCount: 1 });
    const [mail] = transport.sent;
    expect(mail?.to).toBe('new.member@korafoods.in');
    expect(mail?.subject).toBe('Meera Rao invited you to Kora Foods <Lab> on HunchLabs');
    expect(mail?.text).toContain(`http://localhost:3000/auth/invite?token=${VECTOR.token1}`);
    expect(mail?.text).toContain('as Batch manager');
    expect(mail?.html).toContain('Kora Foods &lt;Lab&gt;');
    expect(mail?.html).not.toContain('<Lab>');
    expect(`${mail?.subject} ${mail?.text} ${mail?.html}`).not.toMatch(BANNED);
    expect(logs.join('\n')).not.toContain(VECTOR.token1);
    expect(logs.join('\n')).not.toContain('new.member@');
  });

  it('uses the rotated token after a resend and sends once per link version', async () => {
    const { run, transport } = processorWith(openInvitation({ sendCount: 2 }), 'invitation.resent');
    await run(job);
    await expect(run(job)).resolves.toEqual({ status: 'skipped', reason: 'already_sent' });
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]?.text).toContain(VECTOR.token2);
  });

  it('skips closed invitations and unrelated events', async () => {
    for (const closed of [{ acceptedAt: NOW }, { revokedAt: NOW }, { expiresAt: new Date('2026-12-24T09:00:00Z') }]) {
      const { run, transport } = processorWith(openInvitation(closed));
      await expect(run(job)).resolves.toEqual({ status: 'skipped', reason: 'invitation_closed' });
      expect(transport.sent).toHaveLength(0);
    }
    await expect(processorWith(null).run(job)).resolves.toEqual({ status: 'skipped', reason: 'invitation_not_found' });
    await expect(processorWith(openInvitation(), 'membership.created').run(job)).resolves.toEqual({ status: 'skipped', reason: 'not_an_invitation_event' });
  });
});

describe('e-mail templates (packages/email)', () => {
  const keys: EmailTemplateKey[] = [
    'workspace_invitation',
    'security_notice',
    'account_deletion_scheduled',
    'data_export_ready',
    'campaign_approved',
    'report_ready',
    'study_invitation',
    ...AUTH_CODE_TEMPLATE_KEYS,
  ];

  it('render every key without banned copy', () => {
    for (const key of keys) {
      const mail = renderEmailTemplate(key, {
        appBaseUrl: 'https://hunchlabs.example',
        code: '482913',
        acceptUrl: 'https://hunchlabs.example/auth/invite?token=abc',
        downloadUrl: 'https://hunchlabs.example/export/1',
        expiresAt: '2026-12-25T10:00:00Z',
        scheduledFor: '2027-01-07T10:00:00Z',
        organisationName: 'Kora Foods',
        roleLabel: 'Viewer',
      });
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(`${mail.subject} ${mail.text} ${mail.html}`, key).not.toMatch(BANNED);
      expect(mail.html).toContain('https://hunchlabs.example/legal#privacy');
    }
  });

  it('keeps Supabase auth templates code-only (no links but the legal footer)', () => {
    for (const key of AUTH_CODE_TEMPLATE_KEYS) {
      const template = supabaseAuthTemplate(key);
      expect(template.html).toContain('{{ .Token }}');
      expect(template.html).not.toContain('ConfirmationURL');
      const links = [...template.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      expect(links).toEqual(['{{ .SiteURL }}/legal#terms', '{{ .SiteURL }}/legal#privacy', '{{ .SiteURL }}/legal#grievance']);
    }
    const preview = renderEmailTemplate('auth_signin_code', { code: '482913', siteUrl: 'http://localhost:3000' });
    expect(preview.html).toContain('482913');
    expect(preview.html).not.toContain('{{');
  });

  it('refuses non-http links and expresses times in IST', () => {
    const mail = renderEmailTemplate('workspace_invitation', { acceptUrl: 'javascript:alert(1)', expiresAt: '2026-12-31T10:00:00Z' });
    expect(mail.html).toContain('href="#"');
    expect(mail.text).toContain('IST');
  });
});

describe('e-mail transports', () => {
  let server: Server | null = null;
  afterEach(() => {
    server?.close();
    server = null;
  });

  it('speaks SMTP to a local mail catcher', async () => {
    const received: string[] = [];
    server = createServer((socket) => {
      socket.setEncoding('utf8');
      let inData = false;
      let data = '';
      socket.write('220 test ESMTP\r\n');
      socket.on('data', (chunk: string) => {
        if (inData) {
          data += chunk;
          if (data.endsWith('\r\n.\r\n')) {
            inData = false;
            received.push(data);
            socket.write('250 2.0.0 queued\r\n');
          }
          return;
        }
        for (const line of chunk.split('\r\n').filter(Boolean)) {
          received.push(line);
          if (line.startsWith('EHLO')) socket.write('250-test\r\n250 SMTPUTF8\r\n');
          else if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO')) socket.write('250 OK\r\n');
          else if (line === 'DATA') {
            inData = true;
            socket.write('354 go ahead\r\n');
          } else if (line === 'QUIT') socket.end('221 bye\r\n');
        }
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const transport = new SmtpEmailTransport({ host: '127.0.0.1', port, from: 'HunchLabs <no-reply@hunchlabs.example>' });
    const result = await transport.send({ to: 'new.member@korafoods.in', subject: 'Confirm it’s you', text: 'Hello', html: '<p>Hello</p>', idempotencyKey: 'k' });
    expect(result.messageId).toMatch(/@hunchlabs\.local>$/);
    expect(received).toEqual(expect.arrayContaining(['EHLO hunchlabs-worker', 'MAIL FROM:<no-reply@hunchlabs.example>', 'RCPT TO:<new.member@korafoods.in>', 'DATA']));
    const message = received.find((entry) => entry.includes('MIME-Version')) ?? '';
    expect(message).toContain('Subject: =?UTF-8?B?');
    expect(message).toContain('multipart/alternative');
  });

  it('builds MIME with both parts base64-encoded', () => {
    const mime = buildMime({ to: 'a@b.co', from: 'x@y.co', subject: 'Hi', text: 'plain', html: '<b>rich</b>', idempotencyKey: 'k', messageId: '<m@h>', date: new Date(0) });
    expect(mime).toContain(Buffer.from('plain').toString('base64'));
    expect(mime).toContain(Buffer.from('<b>rich</b>').toString('base64'));
  });

  it('posts to Resend with an idempotency key (mocked fetch)', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const transport = new ResendEmailTransport({ apiKey: 're_test', from: 'x@y.co' }, (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
    }) as typeof fetch);
    await expect(transport.send({ to: 'a@b.co', subject: 's', text: 't', html: 'h', idempotencyKey: 'team-invitation:1:1' })).resolves.toEqual({ messageId: 'email_1' });
    expect(calls[0]?.url).toBe('https://api.resend.com/emails');
    expect((calls[0]?.init.headers as Record<string, string>)['idempotency-key']).toBe('team-invitation:1:1');
  });
});
