import type { MoneyContext } from '@hunchlabs/money';
import { type ConnectionOptions, Queue, Worker } from 'bullmq';

import { WORKER_QUEUES } from '../../queues.js';
import { createMoneyEventsProcessor } from '../money-events/processor.js';
import { createNotificationDispatchProcessor } from '../notification-dispatch/processor.js';
import { moneySweeps, runSweep } from './sweeps.js';

export interface MoneyWorkersOptions {
  ctx: MoneyContext;
  connection: ConnectionOptions;
  /** `REDIS_KEY_PREFIX` (tests: `hl-money-test`). */
  prefix: string;
  sweepIntervalMs: number;
  /** Register the periodic job schedulers (off in tests that drive sweeps directly). */
  schedule?: boolean;
}

/**
 * Money consumers (`money-events`, `notification-dispatch`) and one single-concurrency worker
 * per sweep queue, each fed by a BullMQ job scheduler. Returns the workers; closing a sweep
 * worker also closes its scheduler queue.
 */
export function startMoneyWorkers(options: MoneyWorkersOptions): Worker[] {
  const { ctx, connection, prefix } = options;
  const workers: Worker[] = [
    new Worker(WORKER_QUEUES.MONEY_EVENTS, createMoneyEventsProcessor(ctx), { connection, prefix, concurrency: 2 }),
    new Worker(WORKER_QUEUES.NOTIFICATION_DISPATCH, createNotificationDispatchProcessor({ db: ctx.db, port: ctx.notifier ?? noNotifier }), {
      connection,
      prefix,
      concurrency: 5,
    }),
  ];
  for (const sweep of moneySweeps(options.sweepIntervalMs)) {
    const worker = new Worker(sweep.queue, () => runSweep(ctx, sweep), { connection, prefix, concurrency: 1 });
    if (options.schedule ?? true) {
      const queue = new Queue(sweep.queue, { connection, prefix });
      queue
        .upsertJobScheduler(sweep.schedulerId, sweep.repeat, { name: 'sweep', opts: { attempts: 1, removeOnComplete: 100, removeOnFail: 500 } })
        .catch((error: unknown) => ctx.logger.error('could not register money sweep', { queue: sweep.queue, error: String(error) }));
      worker.on('closed', () => void queue.close());
    }
    worker.on('failed', (job, error) => ctx.logger.error('money sweep failed', { queue: sweep.queue, jobId: job?.id ?? null, error: error.message }));
    workers.push(worker);
  }
  return workers;
}

const noNotifier = {
  async send(): Promise<never> {
    throw new Error('No notification port configured');
  },
};
