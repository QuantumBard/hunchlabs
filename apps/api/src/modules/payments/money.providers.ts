import { Logger, type Provider } from '@nestjs/common';
import type { UserRiskProfileReader } from '@hunchlabs/application';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';
import { createMoneyContext, createPaymentProvider, hydrateMockProvider, type MoneyContext, type MoneyLogger, moneyConfigFromEnv } from '@hunchlabs/money';

import { API_ENV } from '../../config/api-config.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { USER_RISK_PROFILE_READER } from '../identity/identity.tokens';

/** The API's money context (one per process: provider client, config, ciphers). */
export const MONEY_CONTEXT = Symbol('MONEY_CONTEXT');

function nestLogger(): MoneyLogger {
  const logger = new Logger('Money');
  const fmt = (message: string, meta?: Record<string, unknown>) =>
    meta ? `${message} ${JSON.stringify(meta, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))}` : message;
  return {
    info: (message, meta) => logger.log(fmt(message, meta)),
    warn: (message, meta) => logger.warn(fmt(message, meta)),
    error: (message, meta) => logger.error(fmt(message, meta)),
  };
}

export const moneyContextProvider: Provider = {
  provide: MONEY_CONTEXT,
  inject: [API_ENV, PrismaService, USER_RISK_PROFILE_READER],
  useFactory: async (env: ApiEnv, prisma: PrismaService, riskProfiles: UserRiskProfileReader): Promise<MoneyContext> => {
    const config = moneyConfigFromEnv(env, { hosted: isHostedEnvironment(env) });
    const ctx = createMoneyContext({
      db: prisma,
      provider: createPaymentProvider(config.provider),
      config,
      encryptionKey: env.ENCRYPTION_KEY,
      riskProfiles,
      logger: nestLogger(),
    });
    // Local dev: the mock provider lives in memory; rebuild it from our records after a restart.
    await hydrateMockProvider(ctx);
    return ctx;
  },
};
