import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { TenantContext } from '@hunchlabs/auth';
import {
  type CreateProductInput,
  type CreateProductMediaInput,
  createProductMediaSchema,
  createProductSchema,
  type CreateProductVariantInput,
  createProductVariantSchema,
  type CreateUploadIntentInput,
  createUploadIntentSchema,
  type ProductListQuery,
  productListQuerySchema,
  type SubmitProductInput,
  submitProductSchema,
  type UpdateProductInput,
  type UpdateProductMediaInput,
  updateProductMediaSchema,
  updateProductSchema,
  type UpdateProductVariantInput,
  updateProductVariantSchema,
} from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { CurrentTenant, Public, RequirePermission } from '../../identity/decorators';
import { paginated, requestIdOf } from '../../sellers/shared/http';
import { CategoriesService } from '../services/categories.service';
import { ProductsService } from '../services/products.service';
import { UploadsService } from '../services/uploads.service';

/** `GET /v1/categories*` (public, Plan 02 §11.2). */
@ApiTags('catalog')
@Public()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  async list(@Req() request: ApiRequest) {
    return envelope(request, await this.categories.list());
  }

  @Get(':slug/compliance-schema')
  async complianceSchema(@Param('slug') slug: string, @Req() request: ApiRequest) {
    return envelope(request, await this.categories.complianceSchema(slug));
  }
}

/** `/v1/products*` (Plan 02 §11.2); organisation from `X-Organisation-Id`. */
@ApiTags('catalog')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermission('product:read')
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(productListQuerySchema)) query: ProductListQuery,
    @Req() request: ApiRequest,
  ) {
    const { data, page } = await this.products.list(tenant.organisationId, query);
    return paginated(request, data, page);
  }

  @Post()
  @RequirePermission('product:write')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(createProductSchema)) input: CreateProductInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.create(tenant, input, requestIdOf(request)));
  }

  @Get(':productId')
  @RequirePermission('product:read')
  async get(@CurrentTenant() tenant: TenantContext, @Param('productId', ParseUUIDPipe) productId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.products.get(tenant.organisationId, productId));
  }

  @Patch(':productId')
  @RequirePermission('product:write')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(updateProductSchema)) input: UpdateProductInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.update(tenant, productId, input, requestIdOf(request)));
  }

  @Post(':productId/submit')
  @HttpCode(200)
  @RequirePermission('product:submit')
  async submit(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(submitProductSchema)) input: SubmitProductInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.submit(tenant, productId, input, requestIdOf(request)));
  }

  @Post(':productId/archive')
  @HttpCode(200)
  @RequirePermission('product:write')
  async archive(@CurrentTenant() tenant: TenantContext, @Param('productId', ParseUUIDPipe) productId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.products.archive(tenant, productId, requestIdOf(request)));
  }

  @Post(':productId/variants')
  @RequirePermission('product:write')
  async createVariant(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(createProductVariantSchema)) input: CreateProductVariantInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.createVariant(tenant, productId, input, requestIdOf(request)));
  }

  @Patch(':productId/variants/:variantId')
  @RequirePermission('product:write')
  async updateVariant(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body(new ZodValidationPipe(updateProductVariantSchema)) input: UpdateProductVariantInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.updateVariant(tenant, productId, variantId, input, requestIdOf(request)));
  }

  @Post(':productId/media')
  @RequirePermission('product:write')
  async addMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(createProductMediaSchema)) input: CreateProductMediaInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.addMedia(tenant, productId, input, requestIdOf(request)));
  }

  @Patch(':productId/media/:mediaId')
  @RequirePermission('product:write')
  async updateMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body(new ZodValidationPipe(updateProductMediaSchema)) input: UpdateProductMediaInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.products.updateMedia(tenant, productId, mediaId, input, requestIdOf(request)));
  }

  @Delete(':productId/media/:mediaId')
  @HttpCode(204)
  @RequirePermission('product:write')
  async removeMedia(
    @CurrentTenant() tenant: TenantContext,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Req() request: ApiRequest,
  ): Promise<void> {
    await this.products.removeMedia(tenant, productId, mediaId, requestIdOf(request));
  }
}

/** `/v1/uploads*` (Plan 02 §4.6, §11.2). */
@ApiTags('catalog')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Organisation-Id', required: true })
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  /** Signed PUT URL (15 min). Public purposes go to the CDN bucket, KYB/POD/evidence to the private bucket. */
  @Post()
  @RequirePermission('media:upload')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(createUploadIntentSchema)) input: CreateUploadIntentInput,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.uploads.createIntent(tenant, input));
  }

  /** Verifies size/hash against the stored object and runs the scan hook. */
  @Post(':assetId/complete')
  @HttpCode(200)
  @RequirePermission('media:upload')
  async complete(@CurrentTenant() tenant: TenantContext, @Param('assetId', ParseUUIDPipe) assetId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.uploads.complete(tenant, assetId, requestIdOf(request)));
  }
}
