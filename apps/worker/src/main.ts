import { validateEnv, workerEnvSchema } from '@hunchlabs/config';
import { prisma } from '@hunchlabs/database';
import { hydrateMockProvider } from '@hunchlabs/money';

import { startMoneyWorkers } from './jobs/money-sweeps/workers.js';
import { startTeamInvitationEmailWorker } from './jobs/team-invitation-email/worker.js';
import { startBatchScheduleWorker } from './jobs/batch-schedule/worker.js';
import { consoleLogger, createWorkerMoneyContext } from './money/context.js';
import { OutboxPublisher, startOutboxPublisher } from './outbox/outbox-publisher.js';
import { redisConnectionFromUrl } from './redis.js';

async function bootstrap(): Promise<void> {
  const env = validateEnv(workerEnvSchema);
  const connection = redisConnectionFromUrl(env.REDIS_URL);
  const money = createWorkerMoneyContext(env);
  // Local dev: the mock provider lives in memory; rebuild it from our records after a restart.
  await hydrateMockProvider(money);

  const workers = [
    ...startMoneyWorkers({ ctx: money, connection, prefix: env.REDIS_KEY_PREFIX, sweepIntervalMs: env.WORKER_SWEEP_INTERVAL_MS }),
    startTeamInvitationEmailWorker(env, connection, { prefix: env.REDIS_KEY_PREFIX }),
    startBatchScheduleWorker(connection, { prefix: env.REDIS_KEY_PREFIX }),
  ];
  const outboxLogger = consoleLogger('outbox');
  const outbox = startOutboxPublisher(
    new OutboxPublisher({ db: prisma, connection, prefix: env.REDIS_KEY_PREFIX, batchSize: env.OUTBOX_BATCH_SIZE, logger: outboxLogger }),
    { intervalMs: env.OUTBOX_POLL_INTERVAL_MS, logger: outboxLogger },
  );

  const shutdown = async () => {
    await outbox.stop();
    await Promise.all(workers.map((worker) => worker.close()));
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void bootstrap();
