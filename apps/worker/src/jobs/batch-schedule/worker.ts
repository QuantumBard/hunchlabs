import { prisma } from '@hunchlabs/database';
import { type ConnectionOptions, Queue, Worker } from 'bullmq';

import { WORKER_QUEUES } from '../../queues.js';
import { createBatchScheduleProcessor } from './processor.js';

export const BATCH_SCHEDULE_TICK_MS = 60_000;
const SCHEDULER_ID = 'batch-schedule-tick';

export interface BatchScheduleWorkerOptions {
  /** BullMQ key prefix (`REDIS_KEY_PREFIX`); BullMQ's default when omitted. */
  prefix?: string;
  /** Register the repeatable tick (default true). */
  schedule?: boolean;
}

/**
 * `batch-schedule`: a repeatable tick (every minute) that opens due batches and sends cutoff
 * reminders and progress milestones. One job at a time (`concurrency: 1`); the processor is
 * idempotent, so a retried or overlapping tick is harmless.
 */
export function startBatchScheduleWorker(connection: ConnectionOptions, options: BatchScheduleWorkerOptions = {}): Worker {
  const prefixOption = options.prefix ? { prefix: options.prefix } : {};
  const worker = new Worker(WORKER_QUEUES.BATCH_SCHEDULE, createBatchScheduleProcessor({ db: prisma }), {
    connection,
    ...prefixOption,
    concurrency: 1,
  });
  if (options.schedule ?? true) {
    const queue = new Queue(WORKER_QUEUES.BATCH_SCHEDULE, { connection, ...prefixOption });
    queue
      .upsertJobScheduler(SCHEDULER_ID, { every: BATCH_SCHEDULE_TICK_MS }, { name: 'tick', opts: { attempts: 1, removeOnComplete: 100, removeOnFail: 500 } })
      .catch((error: unknown) => console.error('[batch-schedule] could not register the tick', error));
    worker.on('closed', () => void queue.close());
  }
  worker.on('failed', (job, error) => console.error('[batch-schedule] tick failed', { jobId: job?.id ?? null, error: error.message }));
  return worker;
}
