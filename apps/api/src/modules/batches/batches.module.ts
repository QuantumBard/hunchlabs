import { Module } from '@nestjs/common';

import { CatalogModule } from '../catalog/catalog.module';
import { ModerationCoreModule } from '../moderation/core/moderation-core.module';
import { SellersModule } from '../sellers/sellers.module';
import { BatchesController, ProductBatchesController } from './controllers/batches.controller';
import { BatchProgressModule } from './progress/batch-progress.module';
import { BatchLifecycleService } from './services/batch-lifecycle.service';
import { BatchesService } from './services/batches.service';
import { TermsSnapshotBuilder } from './services/terms-snapshot';

/** Batch drafts, terms, review hand-off, publish and lifecycle (Plan 02 M3, §5, §11.3). */
@Module({
  imports: [SellersModule, CatalogModule, ModerationCoreModule, BatchProgressModule],
  controllers: [ProductBatchesController, BatchesController],
  providers: [BatchesService, BatchLifecycleService, TermsSnapshotBuilder],
  exports: [BatchesService, BatchLifecycleService, TermsSnapshotBuilder],
})
export class BatchesModule {}
