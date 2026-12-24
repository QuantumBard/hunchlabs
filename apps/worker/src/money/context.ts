import { isHostedEnvironment, type WorkerEnv } from '@hunchlabs/config';
import { prisma, type PrismaClient } from '@hunchlabs/database';
import {
  createMoneyContext,
  createPaymentProvider,
  type MoneyContext,
  type MoneyLogger,
  moneyConfigFromEnv,
  type NotificationPort,
  type PaymentProviderPort,
} from '@hunchlabs/money';

import { createEmailTransport } from '../jobs/team-invitation-email/email-transport.js';
import { WorkerNotificationPort } from './notifier.js';

/** Structured console logger; callers pass ids and masked values only. */
export function consoleLogger(scope: string): MoneyLogger {
  const line = (level: string, message: string, meta?: Record<string, unknown>) =>
    `[${scope}] ${level} ${message}${meta ? ` ${JSON.stringify(meta, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))}` : ''}`;
  return {
    info: (message, meta) => console.log(line('info', message, meta)),
    warn: (message, meta) => console.warn(line('warn', message, meta)),
    error: (message, meta) => console.error(line('error', message, meta)),
  };
}

export interface WorkerMoneyOverrides {
  db?: PrismaClient;
  provider?: PaymentProviderPort;
  notifier?: NotificationPort;
  logger?: MoneyLogger;
  now?: () => Date;
}

/**
 * One money context per worker process. The mock provider is refused in hosted environments
 * (factory); in local dev the worker's mock learns payments from the signed webhook hints the
 * API's mock delivers, so the two processes never share provider memory.
 */
export function createWorkerMoneyContext(env: WorkerEnv, overrides: WorkerMoneyOverrides = {}): MoneyContext {
  const logger = overrides.logger ?? consoleLogger('money');
  const config = moneyConfigFromEnv(env, { hosted: isHostedEnvironment(env) });
  return createMoneyContext({
    db: overrides.db ?? prisma,
    provider: overrides.provider ?? createPaymentProvider(config.provider),
    config,
    encryptionKey: env.ENCRYPTION_KEY,
    notifier: overrides.notifier ?? new WorkerNotificationPort(createEmailTransport(env), logger),
    logger,
    ...(overrides.now ? { now: overrides.now } : {}),
  });
}
