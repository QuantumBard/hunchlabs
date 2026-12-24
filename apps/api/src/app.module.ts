import { type DynamicModule, Module } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { ApiConfigModule, loadApiEnv } from './config/api-config.module';
import { PlatformModule } from './infrastructure/platform/platform.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { AdminIdentityModule } from './modules/admin-identity/admin-identity.module';
import { BatchesModule } from './modules/batches/batches.module';
import { BatchProgressModule } from './modules/batches/progress/batch-progress.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { GrowthModule } from './modules/growth/growth.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { MoneyApiModule } from './modules/payments/money-api.module';
import { PublicModule } from './modules/public/public.module';
import { SellersModule } from './modules/sellers/sellers.module';

/** Root module. `AppModule.forEnv(env)` lets tests boot the app with an explicit environment. */
@Module({})
export class AppModule {
  static forEnv(env: ApiEnv = loadApiEnv()): DynamicModule {
    return {
      module: AppModule,
      imports: [ApiConfigModule.forEnv(env), PrismaModule, PlatformModule, IdentityModule, HealthModule, AdminIdentityModule, GrowthModule,
        BatchProgressModule, SellersModule, CatalogModule, BatchesModule, PublicModule, ModerationModule, MoneyApiModule],
    };
  }
}
