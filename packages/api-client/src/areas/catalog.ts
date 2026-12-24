import {
  assetSchema,
  categoryComplianceSchemaResponseSchema,
  createProductMediaSchema,
  createProductSchema,
  createProductVariantSchema,
  createUploadIntentSchema,
  productDetailSchema,
  productMediaSchema,
  productSchema,
  productVariantSchema,
  submitProductSchema,
  updateProductMediaSchema,
  updateProductSchema,
  updateProductVariantSchema,
  uploadIntentSchema,
  type AssetDto,
  type CategoryComplianceSchemaResponse,
  type CategoryDto,
  type ProductDetailDto,
  type ProductDto,
  type ProductListQuery,
  type ProductMediaDto,
  type ProductVariantDto,
  type UploadIntentDto,
} from '@hunchlabs/contracts';
import { type BodyOf, type HttpClient, type Paginated, type RequestOptions, seg } from '../core/http.js';

/** Catalogue (Plan 02 §11.2): categories (public), products, variants, uploads, media. */
export function catalogApi(http: HttpClient) {
  return {
    /** `GET /categories` (public). */
    categories(options?: RequestOptions): Promise<CategoryDto[]> {
      return http.call({ method: 'GET', path: '/categories' }, { anonymous: true, ...options });
    },
    /** `GET /categories/:slug/compliance-schema` (public): drives the dynamic compliance form. */
    complianceSchema(categorySlug: string, options?: RequestOptions): Promise<CategoryComplianceSchemaResponse> {
      return http.call(
        {
          method: 'GET',
          path: `/categories/${seg(categorySlug)}/compliance-schema`,
          responseSchema: categoryComplianceSchemaResponseSchema,
        },
        { anonymous: true, ...options },
      );
    },
    /** `GET /products`. */
    products(query: Partial<ProductListQuery> = {}, options?: RequestOptions): Promise<Paginated<ProductDto>> {
      return http.call(
        {
          method: 'GET',
          path: '/products',
          query: { limit: query.limit, cursor: query.cursor, status: query.status, categoryId: query.categoryId },
          tenant: true,
          envelope: 'paginated',
          responseSchema: productSchema,
        },
        options,
      );
    },
    /** `POST /products`: drafts may be incomplete. Returns the product with variants and media. */
    createProduct(body: BodyOf<typeof createProductSchema>, options?: RequestOptions): Promise<ProductDetailDto> {
      return http.call(
        { method: 'POST', path: '/products', body, tenant: true, requestSchema: createProductSchema, responseSchema: productDetailSchema },
        options,
      );
    },
    /** `GET /products/:productId` (with variants and media). */
    product(productId: string, options?: RequestOptions): Promise<ProductDetailDto> {
      return http.call(
        { method: 'GET', path: `/products/${seg(productId)}`, tenant: true, responseSchema: productDetailSchema },
        options,
      );
    },
    /** `PATCH /products/:productId`: editing an APPROVED product needs re-approval. */
    updateProduct(productId: string, body: BodyOf<typeof updateProductSchema>, options?: RequestOptions): Promise<ProductDetailDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/products/${seg(productId)}`,
          body,
          tenant: true,
          requestSchema: updateProductSchema,
          responseSchema: productDetailSchema,
        },
        options,
      );
    },
    /** `POST /products/:productId/submit`: opens `ModerationCase(PRODUCT)`. */
    submitProduct(productId: string, body: BodyOf<typeof submitProductSchema>, options?: RequestOptions): Promise<ProductDetailDto> {
      return http.call(
        {
          method: 'POST',
          path: `/products/${seg(productId)}/submit`,
          body,
          tenant: true,
          requestSchema: submitProductSchema,
          responseSchema: productDetailSchema,
        },
        options,
      );
    },
    /** `POST /products/:productId/archive` (no active batch). */
    archiveProduct(productId: string, options?: RequestOptions): Promise<ProductDetailDto> {
      return http.call(
        { method: 'POST', path: `/products/${seg(productId)}/archive`, body: {}, tenant: true, responseSchema: productDetailSchema },
        options,
      );
    },
    /** `POST /products/:productId/variants`. */
    createVariant(productId: string, body: BodyOf<typeof createProductVariantSchema>, options?: RequestOptions): Promise<ProductVariantDto> {
      return http.call(
        {
          method: 'POST',
          path: `/products/${seg(productId)}/variants`,
          body,
          tenant: true,
          requestSchema: createProductVariantSchema,
          responseSchema: productVariantSchema,
        },
        options,
      );
    },
    /** `PATCH /products/:productId/variants/:variantId`. */
    updateVariant(
      productId: string,
      variantId: string,
      body: BodyOf<typeof updateProductVariantSchema>,
      options?: RequestOptions,
    ): Promise<ProductVariantDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/products/${seg(productId)}/variants/${seg(variantId)}`,
          body,
          tenant: true,
          requestSchema: updateProductVariantSchema,
          responseSchema: productVariantSchema,
        },
        options,
      );
    },

    /** `POST /uploads`: signed PUT URL for a file (see `uploadFile`). */
    createUploadIntent(body: BodyOf<typeof createUploadIntentSchema>, options?: RequestOptions): Promise<UploadIntentDto> {
      return http.call(
        {
          method: 'POST',
          path: '/uploads',
          body,
          tenant: 'optional',
          requestSchema: createUploadIntentSchema,
          responseSchema: uploadIntentSchema,
        },
        options,
      );
    },
    /** `POST /uploads/:assetId/complete`: verifies size/hash, queues the scan and derivatives. */
    completeUpload(assetId: string, options?: RequestOptions): Promise<AssetDto> {
      return http.call(
        { method: 'POST', path: `/uploads/${seg(assetId)}/complete`, body: {}, tenant: 'optional', responseSchema: assetSchema },
        options,
      );
    },

    /** `POST /products/:productId/media`. */
    addMedia(productId: string, body: BodyOf<typeof createProductMediaSchema>, options?: RequestOptions): Promise<ProductMediaDto> {
      return http.call(
        {
          method: 'POST',
          path: `/products/${seg(productId)}/media`,
          body,
          tenant: true,
          requestSchema: createProductMediaSchema,
          responseSchema: productMediaSchema,
        },
        options,
      );
    },
    /** `PATCH /products/:productId/media/:mediaId`: role, alt text, order, render badge. */
    updateMedia(
      productId: string,
      mediaId: string,
      body: BodyOf<typeof updateProductMediaSchema>,
      options?: RequestOptions,
    ): Promise<ProductMediaDto> {
      return http.call(
        {
          method: 'PATCH',
          path: `/products/${seg(productId)}/media/${seg(mediaId)}`,
          body,
          tenant: true,
          requestSchema: updateProductMediaSchema,
          responseSchema: productMediaSchema,
        },
        options,
      );
    },
    /** `DELETE /products/:productId/media/:mediaId` (204). */
    deleteMedia(productId: string, mediaId: string, options?: RequestOptions): Promise<void> {
      return http.call(
        { method: 'DELETE', path: `/products/${seg(productId)}/media/${seg(mediaId)}`, tenant: true, envelope: 'none' },
        options,
      );
    },
  };
}

export type CatalogApi = ReturnType<typeof catalogApi>;

