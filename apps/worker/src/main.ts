import { Worker, type ConnectionOptions } from 'bullmq';
import { WORKER_QUEUES } from './queues.js';
import { processReportGeneration } from './jobs/report-generation/processor.js';
import { processInvitationDispatch } from './jobs/invitation-dispatch/processor.js';

function getRedisConnection(): ConnectionOptions {
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    ...(parsed.password ? { password: parsed.password } : {}),
    maxRetriesPerRequest: null,
  };
}

async function bootstrap(): Promise<void> {
  const connection = getRedisConnection();

  const workers = [
    new Worker(WORKER_QUEUES.REPORT_GENERATION, processReportGeneration, {
      connection,
      concurrency: 2,
    }),
    new Worker(WORKER_QUEUES.INVITATION_DISPATCH, processInvitationDispatch, {
      connection,
      concurrency: 5,
    }),
  ];

  const shutdown = async () => {
    await Promise.all(workers.map((w) => w.close()));
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void bootstrap();
