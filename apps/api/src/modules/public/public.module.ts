import { Module } from '@nestjs/common';

import { BatchesModule } from '../batches/batches.module';
import { StorageModule } from '../catalog/storage/storage.module';
import { SellersModule } from '../sellers/sellers.module';
import { BatchInterestService } from './batch-interest.service';
import { PublicController } from './public.controller';
import { PublicBatchesService } from './public-batches.service';

/** Public storefront reads and "notify me" (Plan 02 §11.5, Plan 03 D11/G4/G5). */
@Module({
  imports: [BatchesModule, StorageModule, SellersModule],
  controllers: [PublicController],
  providers: [PublicBatchesService, BatchInterestService],
})
export class PublicModule {}
