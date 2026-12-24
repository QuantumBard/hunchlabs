import { Module } from '@nestjs/common';

import { ModerationCoreModule } from '../moderation/core/moderation-core.module';
import { CategoriesController, ProductsController, UploadsController } from './controllers/catalog.controller';
import { CategoriesService } from './services/categories.service';
import { ProductsService } from './services/products.service';
import { UploadsService } from './services/uploads.service';
import { StorageModule } from './storage/storage.module';

/**
 * Catalogue (Plan 02 M2, §4, §11.2): categories with compliance schemas, products, variants,
 * uploads (`PublicMediaStoragePort` / `PrivateDocumentStoragePort`) and product media.
 */
@Module({
  imports: [StorageModule, ModerationCoreModule],
  controllers: [CategoriesController, ProductsController, UploadsController],
  providers: [CategoriesService, ProductsService, UploadsService],
  exports: [ProductsService, CategoriesService],
})
export class CatalogModule {}
