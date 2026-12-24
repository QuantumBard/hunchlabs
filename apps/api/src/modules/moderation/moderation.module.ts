import { Module } from '@nestjs/common';

import { AdminIdentityModule } from '../admin-identity/admin-identity.module';
import { BatchesModule } from '../batches/batches.module';
import { CatalogModule } from '../catalog/catalog.module';
import { StorageModule } from '../catalog/storage/storage.module';
import { SellersModule } from '../sellers/sellers.module';
import { AdminModerationService } from './admin-moderation.service';
import { AdminBatchesController, AdminModerationController, AdminSellersController } from './controllers/admin-moderation.controller';
import { ModerationCoreModule } from './core/moderation-core.module';

/** Admin moderation queues, decisions and seller/batch interventions (Plan 02 §4.5, §11.6). */
@Module({
  imports: [AdminIdentityModule, SellersModule, CatalogModule, BatchesModule, StorageModule, ModerationCoreModule],
  controllers: [AdminModerationController, AdminSellersController, AdminBatchesController],
  providers: [AdminModerationService],
})
export class ModerationModule {}
