import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';
import { Prisma, PrismaClient } from '@hunchlabs/database';

import { API_ENV } from '../../config/api-config.module';

/** Transaction client handed to services that must write inside a caller's transaction. */
export type PrismaTx = Prisma.TransactionClient;

/** The API's Prisma client (one pool per process), bound to the validated DATABASE_URL. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(API_ENV) env: ApiEnv) {
    super({ datasourceUrl: env.DATABASE_URL, log: env.NODE_ENV === 'development' ? ['warn', 'error'] : env.NODE_ENV === 'test' ? [] : ['error'] });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
