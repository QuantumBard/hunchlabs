import { Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import {
  COMPLIANCE_SCHEMAS,
  type ComplianceSchemaId,
  type CreateProductInput,
  type CreateProductMediaInput,
  type CreateProductVariantInput,
  MEDIA_ROLE_LIMITS,
  parseComplianceAttributes,
  type ProductDetailDto,
  type ProductDto,
  type ProductListQuery,
  type ProductMediaDto,
  type ProductVariantDto,
  type SubmitProductInput,
  type UpdateProductInput,
  type UpdateProductMediaInput,
  type UpdateProductVariantInput,
} from '@hunchlabs/contracts';
import type { Asset, Prisma, Product, ProductMedia } from '@hunchlabs/database';
import { assertProductTransition, type BatchStatus, type ProductStatus, productArchiveBlockers } from '@hunchlabs/domain';

import { notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { OutboxService } from '../../../infrastructure/platform/outbox.service';
import { PrismaService, type PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { ModerationCaseService } from '../../moderation/core/moderation-case.service';
import { conflict, invalidState, isUniqueViolation, issue, unprocessable, type ValidationIssue } from '../../sellers/shared/http';
import { afterCursorWhere, decodeCursor, pageOf } from '../../sellers/shared/values';
import { asComplianceSchemaId, LABEL_MEDIA_ROLES, toMediaDto, toProductDto, toVariantDto } from '../catalog.mappers';
import { MediaUrls } from '../storage/media-urls.service';

/** Fields whose change on an APPROVED product needs a new listing review (Plan 02 §4.5). */
export const COMPLIANCE_FIELDS: readonly (keyof UpdateProductInput)[] = [
  'complianceAttributes',
  'manufacturerName',
  'manufacturerAddress',
  'packerName',
  'packerAddress',
  'hsnCode',
  'gstRateBps',
  'countryOfOrigin',
  'categoryId',
  'claims',
];

const LOCKED_STATUSES: ReadonlySet<string> = new Set(['IN_REVIEW', 'REJECTED', 'ARCHIVED']);
const SELLER_BLOCKED: ReadonlySet<string> = new Set(['SUSPENDED', 'OFFBOARDED']);

export interface ProductDecisionInput {
  productId: string;
  decision: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT';
  now: Date;
}

type ProductWithRelations = Product & {
  variants: Prisma.ProductVariantGetPayload<object>[];
  media: Array<ProductMedia & { asset: Asset }>;
};

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly cases: ModerationCaseService,
    private readonly urls: MediaUrls,
  ) {}

  // ---------------------------------------------------------------------------------------
  // Products
  // ---------------------------------------------------------------------------------------

  async list(organisationId: string, query: ProductListQuery) {
    const cursor = decodeCursor(query.cursor);
    const rows = await this.prisma.product.findMany({
      where: {
        organisationId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...afterCursorWhere(cursor),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const { items, page } = pageOf(rows, query.limit);
    return { data: items.map(toProductDto), page };
  }

  async get(organisationId: string, productId: string): Promise<ProductDetailDto> {
    return this.detail(await this.loadWithRelations(this.prisma, organisationId, productId));
  }

  async detail(product: ProductWithRelations): Promise<ProductDetailDto> {
    const media = await Promise.all(
      [...product.media]
        .sort((a, b) => a.role.localeCompare(b.role) || a.displayOrder - b.displayOrder)
        .map(async (item) => toMediaDto(item, await this.urls.previewUrl(item.asset, item.moderationStatus))),
    );
    return { ...toProductDto(product), variants: product.variants.map(toVariantDto), media };
  }

  async create(tenant: TenantContext, input: CreateProductInput, requestId: string): Promise<ProductDetailDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const schemaId = await this.categorySchema(input.categoryId);
    try {
      const product = await this.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            organisationId: tenant.organisationId,
            categoryId: input.categoryId,
            slug: input.slug,
            title: input.title,
            brandName: input.brandName,
            shortDescription: input.shortDescription,
            description: input.description ?? '',
            story: input.story ?? null,
            hsnCode: input.hsnCode,
            gstRateBps: input.gstRateBps,
            countryOfOrigin: input.countryOfOrigin,
            manufacturerName: input.manufacturerName ?? '',
            manufacturerAddress: input.manufacturerAddress ?? '',
            packerName: input.packerName ?? null,
            packerAddress: input.packerAddress ?? null,
            complianceSchemaId: schemaId,
            complianceSchemaVersion: COMPLIANCE_SCHEMAS[schemaId].version,
            complianceAttributes: (input.complianceAttributes ?? {}) as Prisma.InputJsonValue,
            claims: input.claims as Prisma.InputJsonValue,
            createdById: tenant.userId,
          },
        });
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: tenant.organisationId,
          action: 'product.created',
          resourceType: 'Product',
          resourceId: created.id,
          requestId,
          metadata: { slug: created.slug, categoryId: created.categoryId },
        });
        return created;
      });
      return this.get(tenant.organisationId, product.id);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('You already have a product with this slug.', { reason: 'SLUG_TAKEN', field: 'slug' });
      throw error;
    }
  }

  async update(tenant: TenantContext, productId: string, input: UpdateProductInput, requestId: string): Promise<ProductDetailDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.load(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);

    const data: Prisma.ProductUncheckedUpdateInput = {};
    const changed: string[] = [];
    for (const [key, value] of Object.entries(input) as Array<[keyof UpdateProductInput, unknown]>) {
      if (value === undefined) continue;
      const current = (product as Record<string, unknown>)[key];
      if (JSON.stringify(current ?? null) === JSON.stringify(value)) continue;
      (data as Record<string, unknown>)[key] = key === 'complianceAttributes' || key === 'claims' ? (value as Prisma.InputJsonValue) : value;
      changed.push(key);
    }
    if (input.categoryId !== undefined && input.categoryId !== product.categoryId) {
      const schemaId = await this.categorySchema(input.categoryId);
      if (product.status === 'APPROVED') {
        throw invalidState('An approved product cannot move to another category. Create a new product instead.');
      }
      data.complianceSchemaId = schemaId;
      data.complianceSchemaVersion = COMPLIANCE_SCHEMAS[schemaId].version;
    }
    if (changed.length === 0) return this.get(tenant.organisationId, productId);

    const reReview = product.status === 'APPROVED' && changed.some((key) => (COMPLIANCE_FIELDS as readonly string[]).includes(key));
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: product.id },
          data: { ...data, ...(product.status === 'APPROVED' ? { currentRevision: { increment: 1 } } : {}) },
        });
        if (reReview) await this.reopenForReview(tx, product.id, tenant, requestId, { trigger: 'COMPLIANCE_EDIT', fields: changed });
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: tenant.organisationId,
          action: 'product.updated',
          resourceType: 'Product',
          resourceId: product.id,
          requestId,
          metadata: { fields: changed, reReview },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('You already have a product with this slug.', { reason: 'SLUG_TAKEN', field: 'slug' });
      throw error;
    }
    return this.get(tenant.organisationId, productId);
  }

  /** `POST /products/:productId/submit`: completeness checks, then `ModerationCase(PRODUCT)`. */
  async submit(tenant: TenantContext, productId: string, input: SubmitProductInput, requestId: string): Promise<ProductDetailDto> {
    const profile = await this.assertSellerCanEdit(tenant.organisationId);
    if (profile.verificationStatus === 'REJECTED') throw invalidState('A rejected business cannot submit products.');
    const product = await this.loadWithRelations(this.prisma, tenant.organisationId, productId);
    const status = product.status as ProductStatus;
    if (status !== 'DRAFT' && status !== 'CHANGES_REQUESTED') {
      throw invalidState(`A ${status} product cannot be submitted.`, { status });
    }
    assertProductTransition(status, 'IN_REVIEW');
    const issues = await this.submitIssues(product);
    if (issues.length > 0) throw unprocessable('Complete the product before submitting.', { issues });

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.updateMany({
        where: { id: product.id, status },
        data: { status: 'IN_REVIEW', submittedAt: new Date(), needsComplianceUpdate: false },
      });
      if (updated.count !== 1) throw invalidState('The product changed while submitting. Reload and try again.');
      await this.cases.open(tx, {
        subjectType: 'PRODUCT',
        subjectId: product.id,
        organisationId: tenant.organisationId,
        subjectVersion: product.currentRevision,
        checklist: { trigger: 'SUBMITTED', noteToReviewer: input.noteToReviewer ?? null },
      });
      await this.outbox.append(tx, {
        eventType: 'product.submitted',
        aggregateId: product.id,
        payload: { productId: product.id, organisationId: tenant.organisationId },
      });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'product.submitted',
        resourceType: 'Product',
        resourceId: product.id,
        requestId,
        metadata: { revision: product.currentRevision },
      });
    });
    return this.get(tenant.organisationId, productId);
  }

  async archive(tenant: TenantContext, productId: string, requestId: string): Promise<ProductDetailDto> {
    const product = await this.load(this.prisma, tenant.organisationId, productId);
    const batches = await this.prisma.batch.findMany({ where: { productId }, select: { status: true } });
    const blockers = productArchiveBlockers({
      productStatus: product.status as ProductStatus,
      batchStatuses: batches.map((batch) => batch.status as BatchStatus),
    });
    if (blockers.length > 0) throw invalidState('This product cannot be archived yet.', { blockers });
    assertProductTransition('APPROVED', 'ARCHIVED');
    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id: product.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'product.archived',
        resourceType: 'Product',
        resourceId: product.id,
        requestId,
      });
    });
    return this.get(tenant.organisationId, productId);
  }

  // ---------------------------------------------------------------------------------------
  // Variants
  // ---------------------------------------------------------------------------------------

  async createVariant(tenant: TenantContext, productId: string, input: CreateProductVariantInput, requestId: string): Promise<ProductVariantDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.load(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);
    try {
      const variant = await this.prisma.$transaction(async (tx) => {
        const created = await tx.productVariant.create({
          data: {
            organisationId: tenant.organisationId,
            productId: product.id,
            sku: input.sku,
            name: input.name,
            attributes: input.attributes as Prisma.InputJsonValue,
            netQuantityValue: input.netQuantityValue,
            netQuantityUnit: input.netQuantityUnit,
            mrpMinor: BigInt(input.mrpMinor),
            shippingWeightGrams: input.shippingWeightGrams,
            lengthMm: input.lengthMm,
            widthMm: input.widthMm,
            heightMm: input.heightMm,
          },
        });
        await this.afterChildEdit(tx, product, tenant, requestId, 'VARIANT_ADDED', true);
        return created;
      });
      return toVariantDto(variant);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('This SKU is already used in your catalogue.', { reason: 'SKU_TAKEN', field: 'sku' });
      throw error;
    }
  }

  async updateVariant(
    tenant: TenantContext,
    productId: string,
    variantId: string,
    input: UpdateProductVariantInput,
    requestId: string,
  ): Promise<ProductVariantDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.load(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);
    const variant = await this.prisma.productVariant.findFirst({ where: { id: variantId, productId: product.id } });
    if (!variant) throw notFound('Variant not found.');
    const data: Prisma.ProductVariantUncheckedUpdateInput = {
      ...(input.sku !== undefined ? { sku: input.sku } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.attributes !== undefined ? { attributes: input.attributes as Prisma.InputJsonValue } : {}),
      ...(input.netQuantityValue !== undefined ? { netQuantityValue: input.netQuantityValue } : {}),
      ...(input.netQuantityUnit !== undefined ? { netQuantityUnit: input.netQuantityUnit } : {}),
      ...(input.mrpMinor !== undefined ? { mrpMinor: BigInt(input.mrpMinor) } : {}),
      ...(input.shippingWeightGrams !== undefined ? { shippingWeightGrams: input.shippingWeightGrams } : {}),
      ...(input.lengthMm !== undefined ? { lengthMm: input.lengthMm } : {}),
      ...(input.widthMm !== undefined ? { widthMm: input.widthMm } : {}),
      ...(input.heightMm !== undefined ? { heightMm: input.heightMm } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };
    // Declared quantity and MRP are label facts (LM r. 6); a discontinued SKU only hides it.
    const material = ['netQuantityValue', 'netQuantityUnit', 'mrpMinor', 'sku', 'name'].some(
      (key) => (input as Record<string, unknown>)[key] !== undefined,
    );
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.productVariant.update({ where: { id: variant.id }, data });
        await this.afterChildEdit(tx, product, tenant, requestId, 'VARIANT_UPDATED', material);
        return saved;
      });
      return toVariantDto(updated);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('This SKU is already used in your catalogue.', { reason: 'SKU_TAKEN', field: 'sku' });
      throw error;
    }
  }

  // ---------------------------------------------------------------------------------------
  // Media
  // ---------------------------------------------------------------------------------------

  async addMedia(tenant: TenantContext, productId: string, input: CreateProductMediaInput, requestId: string): Promise<ProductMediaDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.loadWithRelations(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);
    const asset = await this.prisma.asset.findFirst({ where: { id: input.assetId, organisationId: tenant.organisationId } });
    const problems: ValidationIssue[] = [];
    if (!asset) problems.push(issue('INVALID_ASSET', 'assetId', 'Unknown asset'));
    else {
      if (asset.purpose !== 'PRODUCT_MEDIA' && asset.purpose !== 'LABEL') problems.push(issue('INVALID_ASSET', 'assetId', 'Upload with purpose PRODUCT_MEDIA or LABEL'));
      if (!asset.uploadCompletedAt) problems.push(issue('UPLOAD_INCOMPLETE', 'assetId', 'Complete the upload first'));
      if (asset.scanStatus !== 'CLEAN') problems.push(issue('FILE_NOT_CLEAN', 'assetId', 'The file has not passed the safety scan'));
      const isVideo = asset.mimeType.startsWith('video/');
      if (input.role === 'VIDEO' ? !isVideo : !asset.mimeType.startsWith('image/')) {
        problems.push(issue('MIME_ROLE_MISMATCH', 'role', input.role === 'VIDEO' ? 'VIDEO needs a video file' : 'This role needs an image'));
      }
    }
    if (input.variantId && !product.variants.some((variant) => variant.id === input.variantId)) {
      problems.push(issue('INVALID_VARIANT', 'variantId', 'The variant does not belong to this product'));
    }
    if (product.media.some((media) => media.assetId === input.assetId)) problems.push(issue('DUPLICATE_MEDIA', 'assetId', 'This file is already attached'));
    if (product.media.filter((media) => media.role === input.role).length >= MEDIA_ROLE_LIMITS[input.role]) {
      problems.push(issue('MEDIA_ROLE_LIMIT', 'role', `At most ${MEDIA_ROLE_LIMITS[input.role]} ${input.role} item(s)`));
    }
    if (problems.length > 0) throw unprocessable('This media cannot be added.', { issues: problems });

    const label = LABEL_MEDIA_ROLES.has(input.role);
    const media = await this.prisma.$transaction(async (tx) => {
      const created = await tx.productMedia.create({
        data: {
          organisationId: tenant.organisationId,
          productId: product.id,
          variantId: input.variantId ?? null,
          assetId: input.assetId,
          role: input.role,
          altText: input.altText,
          displayOrder: input.displayOrder,
          isRender: input.isRender,
        },
      });
      if (product.status === 'APPROVED') {
        if (label) {
          await tx.product.update({ where: { id: product.id }, data: { currentRevision: { increment: 1 } } });
          await this.reopenForReview(tx, product.id, tenant, requestId, { trigger: 'LABEL_MEDIA', mediaId: created.id });
        } else {
          // Non-label media on a live listing goes through the media queue only (§4.5).
          await this.cases.open(tx, { subjectType: 'MEDIA', subjectId: created.id, organisationId: tenant.organisationId, checklist: { productId: product.id, role: input.role } });
        }
      }
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'product_media.added',
        resourceType: 'ProductMedia',
        resourceId: created.id,
        requestId,
        metadata: { productId: product.id, role: input.role, assetId: input.assetId },
      });
      return created;
    });
    return toMediaDto(media, await this.urls.previewUrl(asset!, media.moderationStatus));
  }

  async updateMedia(
    tenant: TenantContext,
    productId: string,
    mediaId: string,
    input: UpdateProductMediaInput,
    requestId: string,
  ): Promise<ProductMediaDto> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.loadWithRelations(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);
    const media = product.media.find((item) => item.id === mediaId);
    if (!media) throw notFound('Media not found.');
    if (input.role && input.role !== media.role) {
      if (product.media.filter((item) => item.role === input.role).length >= MEDIA_ROLE_LIMITS[input.role]) {
        throw unprocessable('This media cannot change role.', { issues: [issue('MEDIA_ROLE_LIMIT', 'role', `At most ${MEDIA_ROLE_LIMITS[input.role]} ${input.role} item(s)`)] });
      }
      const isVideo = media.asset.mimeType.startsWith('video/');
      if ((input.role === 'VIDEO') !== isVideo) throw unprocessable('This media cannot change role.', { issues: [issue('MIME_ROLE_MISMATCH', 'role', 'Role does not fit the file type')] });
    }
    const labelChange = input.role !== undefined && input.role !== media.role && (LABEL_MEDIA_ROLES.has(input.role) || LABEL_MEDIA_ROLES.has(media.role));
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.productMedia.update({
        where: { id: media.id },
        data: {
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.altText !== undefined ? { altText: input.altText } : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          ...(input.isRender !== undefined ? { isRender: input.isRender } : {}),
        },
      });
      if (product.status === 'APPROVED' && labelChange) {
        await tx.product.update({ where: { id: product.id }, data: { currentRevision: { increment: 1 } } });
        await this.reopenForReview(tx, product.id, tenant, requestId, { trigger: 'LABEL_MEDIA', mediaId: media.id });
      }
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'product_media.updated',
        resourceType: 'ProductMedia',
        resourceId: media.id,
        requestId,
        metadata: { fields: Object.keys(input) },
      });
      return saved;
    });
    return toMediaDto(updated, await this.urls.previewUrl(media.asset, updated.moderationStatus));
  }

  async removeMedia(tenant: TenantContext, productId: string, mediaId: string, requestId: string): Promise<void> {
    await this.assertSellerCanEdit(tenant.organisationId);
    const product = await this.loadWithRelations(this.prisma, tenant.organisationId, productId);
    this.assertEditable(product);
    const media = product.media.find((item) => item.id === mediaId);
    if (!media) throw notFound('Media not found.');
    const schemaId = asComplianceSchemaId(product.complianceSchemaId);
    const required = schemaId ? COMPLIANCE_SCHEMAS[schemaId].requiredMediaRoles : [];
    const remaining = product.media.filter((item) => item.id !== media.id && item.role === media.role).length;
    if (product.status === 'APPROVED' && required.includes(media.role) && remaining === 0) {
      throw invalidState(`An approved product must keep its ${media.role} image. Add a replacement first.`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.productMedia.delete({ where: { id: media.id } });
      await this.cases.closeOpen(tx, 'MEDIA', media.id);
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'product_media.removed',
        resourceType: 'ProductMedia',
        resourceId: media.id,
        requestId,
        metadata: { productId: product.id, role: media.role },
      });
    });
  }

  // ---------------------------------------------------------------------------------------
  // Admin decisions (called by the moderation module inside its transaction)
  // ---------------------------------------------------------------------------------------

  async applyDecision(tx: PrismaTx, input: ProductDecisionInput): Promise<{ from: string; to: string; organisationId: string }> {
    const product = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });
    const from = product.status as ProductStatus;
    const to: ProductStatus = input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : 'REJECTED';
    assertProductTransition(from, to);
    if (to === 'APPROVED') {
      await tx.product.update({
        where: { id: product.id },
        data: { status: 'APPROVED', approvedRevision: product.currentRevision, approvedAt: input.now },
      });
      const media = await tx.productMedia.findMany({ where: { productId: product.id, moderationStatus: 'PENDING' }, include: { asset: true } });
      const clean = media.filter((item) => item.asset.scanStatus === 'CLEAN');
      if (clean.length > 0) {
        await tx.productMedia.updateMany({ where: { id: { in: clean.map((item) => item.id) } }, data: { moderationStatus: 'APPROVED' } });
        await tx.asset.updateMany({ where: { id: { in: clean.map((item) => item.assetId) } }, data: { moderationStatus: 'APPROVED' } });
        for (const item of clean) await this.cases.closeOpen(tx, 'MEDIA', item.id, input.now);
      }
      await this.outbox.append(tx, {
        eventType: 'product.approved',
        aggregateId: product.id,
        payload: { productId: product.id, organisationId: product.organisationId },
      });
    } else {
      await tx.product.update({ where: { id: product.id }, data: { status: to } });
      if (to === 'REJECTED') {
        await this.outbox.append(tx, {
          eventType: 'product.rejected',
          aggregateId: product.id,
          payload: { productId: product.id, organisationId: product.organisationId },
        });
      }
    }
    return { from, to, organisationId: product.organisationId };
  }

  /** MEDIA case: APPROVE / REJECT one media item of a live listing. */
  async applyMediaDecision(tx: PrismaTx, mediaId: string, decision: 'APPROVE' | 'REJECT'): Promise<{ productId: string; organisationId: string }> {
    const media = await tx.productMedia.findUniqueOrThrow({ where: { id: mediaId } });
    const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await tx.productMedia.update({ where: { id: media.id }, data: { moderationStatus: status } });
    await tx.asset.update({ where: { id: media.assetId }, data: { moderationStatus: status } });
    return { productId: media.productId, organisationId: media.organisationId };
  }

  // ---------------------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------------------

  async submitIssues(product: ProductWithRelations): Promise<ValidationIssue[]> {
    const issues: ValidationIssue[] = [];
    const schemaId = asComplianceSchemaId(product.complianceSchemaId);
    const category = await this.prisma.category.findUnique({ where: { id: product.categoryId } });
    if (!schemaId || !category || category.status !== 'ACTIVE' || !category.preorderEnabled) {
      issues.push(issue('CATEGORY_NOT_ENABLED', 'categoryId', 'This category does not take pre-orders'));
      return issues;
    }
    const entry = COMPLIANCE_SCHEMAS[schemaId];
    const parsed = parseComplianceAttributes(schemaId, product.complianceAttributes);
    if (!parsed.success) {
      for (const zodIssue of parsed.error.issues.slice(0, 50)) {
        issues.push(issue(`COMPLIANCE_${zodIssue.code.toUpperCase()}`, ['complianceAttributes', ...zodIssue.path.map(String)], zodIssue.message));
      }
    }
    if (product.description.trim().length < 20) issues.push(issue('DESCRIPTION_REQUIRED', 'description', 'Add a description of at least 20 characters'));
    if (product.manufacturerName.trim().length < 2) issues.push(issue('MANUFACTURER_REQUIRED', 'manufacturerName', 'Add the manufacturer name'));
    if (product.manufacturerAddress.trim().length < 5) issues.push(issue('MANUFACTURER_REQUIRED', 'manufacturerAddress', 'Add the manufacturer address'));
    if (!product.variants.some((variant) => variant.status === 'ACTIVE')) issues.push(issue('VARIANT_REQUIRED', 'variants', 'Add at least one active variant'));

    for (const role of entry.requiredMediaRoles) {
      const ok = product.media.some((media) => media.role === role && media.asset.scanStatus === 'CLEAN' && media.moderationStatus !== 'REJECTED');
      if (!ok) issues.push(issue('MEDIA_REQUIRED', ['media', role], `Add a ${role} image`));
    }

    const requiredLicences = new Set<string>([...entry.requiredLicenceTypes, ...category.requiredLicenceTypes]);
    if (requiredLicences.size > 0) {
      const now = new Date();
      const licences = await this.prisma.complianceLicence.findMany({
        where: {
          organisationId: product.organisationId,
          licenceType: { in: [...requiredLicences] },
          verificationStatus: { in: ['PENDING', 'VERIFIED'] },
          OR: [{ validUntil: null }, { validUntil: { gt: now } }],
        },
      });
      for (const type of requiredLicences) {
        if (!licences.some((licence) => licence.licenceType === type)) {
          issues.push(issue('LICENCE_REQUIRED', ['licences', type], `Add a valid ${type} licence to your business profile`));
        }
      }
      const fssai = (product.complianceAttributes as Record<string, unknown> | null)?.fssaiLicenceNumber;
      if (requiredLicences.has('FSSAI') && typeof fssai === 'string' && !licences.some((licence) => licence.licenceType === 'FSSAI' && licence.number === fssai)) {
        issues.push(issue('FSSAI_NOT_ON_FILE', ['complianceAttributes', 'fssaiLicenceNumber'], 'The FSSAI number must match a licence on your business profile'));
      }
    }
    return issues;
  }

  private async reopenForReview(tx: PrismaTx, productId: string, tenant: TenantContext, requestId: string, trigger: Record<string, unknown>): Promise<void> {
    const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
    assertProductTransition(product.status as ProductStatus, 'IN_REVIEW');
    await tx.product.update({ where: { id: productId }, data: { status: 'IN_REVIEW', submittedAt: new Date() } });
    await this.cases.open(tx, {
      subjectType: 'PRODUCT',
      subjectId: productId,
      organisationId: tenant.organisationId,
      subjectVersion: product.currentRevision,
      checklist: trigger,
      priority: 1,
    });
    await this.outbox.append(tx, { eventType: 'product.submitted', aggregateId: productId, payload: { productId, organisationId: tenant.organisationId } });
    await this.audit.record(tx, {
      actorId: tenant.userId,
      organisationId: tenant.organisationId,
      action: 'product.re_review_required',
      resourceType: 'Product',
      resourceId: productId,
      requestId,
      metadata: trigger,
    });
  }

  /** Variant/media edits on an APPROVED product bump the revision; material ones need review. */
  private async afterChildEdit(tx: PrismaTx, product: Product, tenant: TenantContext, requestId: string, trigger: string, material: boolean): Promise<void> {
    if (product.status !== 'APPROVED') return;
    await tx.product.update({ where: { id: product.id }, data: { currentRevision: { increment: 1 } } });
    if (material) await this.reopenForReview(tx, product.id, tenant, requestId, { trigger });
  }

  private assertEditable(product: Product): void {
    if (LOCKED_STATUSES.has(product.status)) {
      throw invalidState(
        product.status === 'IN_REVIEW' ? 'The product is being reviewed. Edit it after the decision.' : `A ${product.status} product cannot be edited.`,
        { status: product.status },
      );
    }
  }

  private async assertSellerCanEdit(organisationId: string) {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: organisationId }, include: { sellerProfile: true } });
    if (!organisation?.sellerProfile) throw notFound('Organisation not found.');
    if (organisation.status !== 'ACTIVE' || SELLER_BLOCKED.has(organisation.sellerProfile.verificationStatus)) {
      throw invalidState('This business is suspended; the catalogue is read-only.');
    }
    return organisation.sellerProfile;
  }

  private async categorySchema(categoryId: string): Promise<ComplianceSchemaId> {
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    const schemaId = asComplianceSchemaId(category?.complianceSchemaId);
    if (!category || category.status !== 'ACTIVE' || !category.preorderEnabled || !schemaId) {
      throw unprocessable('Choose a category that takes pre-orders.', {
        issues: [issue('CATEGORY_NOT_ENABLED', 'categoryId', 'Unknown category, or one without pre-orders')],
      });
    }
    return schemaId;
  }

  private async load(client: PrismaTx | PrismaService, organisationId: string, productId: string): Promise<Product> {
    const product = await client.product.findFirst({ where: { id: productId, organisationId } });
    if (!product) throw notFound('Product not found.');
    return product;
  }

  private async loadWithRelations(client: PrismaTx | PrismaService, organisationId: string, productId: string): Promise<ProductWithRelations> {
    const product = await client.product.findFirst({
      where: { id: productId, organisationId },
      include: { variants: { orderBy: { createdAt: 'asc' } }, media: { include: { asset: true }, orderBy: { displayOrder: 'asc' } } },
    });
    if (!product) throw notFound('Product not found.');
    return product;
  }

  /** Admin view of a product (any organisation). */
  async adminDetail(productId: string): Promise<ProductDetailDto | null> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { variants: { orderBy: { createdAt: 'asc' } }, media: { include: { asset: true }, orderBy: { displayOrder: 'asc' } } },
    });
    return product ? this.detail(product) : null;
  }
}
