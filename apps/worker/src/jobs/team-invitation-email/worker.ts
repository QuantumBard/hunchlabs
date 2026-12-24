import type { WorkerEnv } from '@hunchlabs/config';
import { prisma } from '@hunchlabs/database';
import { type ConnectionOptions, Worker } from 'bullmq';

import { WORKER_QUEUES } from '../../queues.js';
import { createEmailTransport } from './email-transport.js';
import { createTeamInvitationEmailProcessor } from './processor.js';

/** BullMQ worker for `team-invitation-email` (fed by the outbox publisher with `OutboxJobData`). */
export function startTeamInvitationEmailWorker(
  env: Pick<WorkerEnv, 'ENCRYPTION_KEY' | 'APP_BASE_URL' | 'EMAIL_PROVIDER' | 'SMTP_HOST' | 'SMTP_PORT' | 'RESEND_API_KEY' | 'EMAIL_FROM'>,
  connection: ConnectionOptions,
  /** BullMQ key prefix (`REDIS_KEY_PREFIX`). BullMQ's default (`bull`) when omitted. */
  options: { prefix?: string } = {},
): Worker {
  const processor = createTeamInvitationEmailProcessor({
    db: prisma,
    transport: createEmailTransport(env),
    encryptionKey: env.ENCRYPTION_KEY,
    appBaseUrl: env.APP_BASE_URL,
  });
  return new Worker(WORKER_QUEUES.TEAM_INVITATION_EMAIL, processor, {
    connection,
    concurrency: 5,
    ...(options.prefix ? { prefix: options.prefix } : {}),
  });
}
