import { randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Permission, TenantContext } from '@hunchlabs/auth';
import type { AssetDto, CreateUploadIntentInput, UploadIntentDto } from '@hunchlabs/contracts';

import { ApiException, forbidden, notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { conflict, issue, rateLimited, unprocessable } from '../../sellers/shared/http';
import { iso } from '../../sellers/shared/values';
import { toAssetDto } from '../catalog.mappers';
import { MEDIA_SCANNER, type MediaScannerPort } from '../storage/media-scanner';
import { MediaUrls } from '../storage/media-urls.service';
import { type ObjectStoragePort, storageKeyFor, UPLOAD_URL_TTL_SEC } from '../storage/storage.ports';

/** Purposes stored in the public media bucket (CDN); everything else is private (Plan 02 §4.6). */
export const PUBLIC_PURPOSES: ReadonlySet<string> = new Set(['PRODUCT_MEDIA', 'LABEL', 'BATCH_UPDATE']);

/** Extra permission per purpose on top of `media:upload`. */
const PURPOSE_PERMISSION: Readonly<Record<CreateUploadIntentInput['purpose'], Permission>> = {
  PRODUCT_MEDIA: 'product:write',
  LABEL: 'product:write',
  BATCH_UPDATE: 'batch:manage',
  KYB_DOC: 'seller_profile:manage',
  POD: 'dispatch:manage',
  GRIEVANCE_EVIDENCE: 'grievance:respond',
};

/** Incomplete upload intents allowed per organisation per day. */
const MAX_OPEN_INTENTS_PER_DAY = 200;

@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly urls: MediaUrls,
    @Inject(MEDIA_SCANNER) private readonly scanner: MediaScannerPort,
  ) {}

  /** `POST /uploads`: creates a PENDING asset and returns a signed PUT URL (15 minutes). */
  async createIntent(tenant: TenantContext, input: CreateUploadIntentInput): Promise<UploadIntentDto> {
    const needed = PURPOSE_PERMISSION[input.purpose];
    if (!tenant.permissions.includes(needed)) {
      throw forbidden('PERMISSION_DENIED', `Uploading ${input.purpose} files needs ${needed}.`, { required: needed });
    }
    const open = await this.prisma.asset.count({
      where: { organisationId: tenant.organisationId, uploadCompletedAt: null, createdAt: { gte: new Date(Date.now() - 86_400_000) } },
    });
    if (open >= MAX_OPEN_INTENTS_PER_DAY) throw rateLimited('Too many unfinished uploads. Complete or retry them later.');

    const visibility = PUBLIC_PURPOSES.has(input.purpose) ? 'PUBLIC' : 'PRIVATE';
    const storage = this.storageFor(visibility);
    const assetId = randomUUID();
    const storageKey = storageKeyFor({ organisationId: tenant.organisationId, purpose: input.purpose, assetId, mimeType: input.mimeType });
    const signed = await storage.createSignedUploadUrl({
      storageKey,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
      expiresInSec: UPLOAD_URL_TTL_SEC,
    });
    await this.prisma.asset.create({
      data: {
        id: assetId,
        organisationId: tenant.organisationId,
        uploadedById: tenant.userId,
        purpose: input.purpose,
        visibility,
        storageProvider: storage.provider,
        bucket: storage.bucket,
        storageKey,
        mimeType: input.mimeType,
        sizeBytes: BigInt(input.sizeBytes),
        sha256: input.sha256,
      },
    });
    return { assetId, uploadUrl: signed.uploadUrl, method: 'PUT', headers: signed.headers, expiresAt: iso(signed.expiresAt), visibility };
  }

  /** `POST /uploads/:assetId/complete`: verifies size/hash and runs the scan hook. */
  async complete(tenant: TenantContext, assetId: string, requestId: string): Promise<AssetDto> {
    const asset = await this.prisma.asset.findFirst({ where: { id: assetId, organisationId: tenant.organisationId } });
    if (!asset) throw notFound('Upload not found.');
    if (asset.uploadCompletedAt) return toAssetDto(asset, this.urls.publicUrl(asset, asset.moderationStatus));

    const stored = await this.storageFor(asset.visibility).stat(asset.storageKey);
    if (!stored) throw conflict('The file has not been uploaded yet.', { reason: 'UPLOAD_NOT_FOUND' });
    const problems = [];
    if (stored.sizeBytes !== Number(asset.sizeBytes)) {
      problems.push(issue('SIZE_MISMATCH', 'sizeBytes', `Uploaded ${stored.sizeBytes} bytes, declared ${asset.sizeBytes}`));
    }
    if (stored.sha256 !== null && stored.sha256 !== asset.sha256) {
      problems.push(issue('CHECKSUM_MISMATCH', 'sha256', 'The uploaded file does not match the declared SHA-256'));
    }
    if (problems.length > 0) {
      await this.prisma.asset.update({ where: { id: asset.id }, data: { scanStatus: 'FAILED' } });
      throw unprocessable('The uploaded file does not match the upload request. Start a new upload.', { issues: problems });
    }

    const scan = await this.scanner.scan({
      assetId: asset.id,
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      sha256: asset.sha256,
      sizeBytes: stored.sizeBytes,
    });
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.asset.update({
        where: { id: asset.id },
        data: { uploadCompletedAt: new Date(), scanStatus: scan.status, ...(scan.status === 'QUARANTINED' ? { moderationStatus: 'REJECTED' } : {}) },
      });
      if (scan.status === 'QUARANTINED') {
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: tenant.organisationId,
          action: 'asset.quarantined',
          resourceType: 'Asset',
          resourceId: asset.id,
          requestId,
          metadata: { reason: scan.reason ?? null, purpose: asset.purpose },
        });
      }
      return saved;
    });
    if (scan.status === 'QUARANTINED') {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'SEMANTIC_VALIDATION_ERROR', 'This file failed the safety scan and cannot be used.', {
        issues: [issue('FILE_QUARANTINED', 'assetId', 'Quarantined by the malware scan')],
        asset: toAssetDto(updated, null),
      });
    }
    return toAssetDto(updated, this.urls.publicUrl(updated, updated.moderationStatus));
  }

  private storageFor(visibility: string): ObjectStoragePort {
    return visibility === 'PUBLIC' ? this.urls.publicStorage : this.urls.privateStorage;
  }
}
