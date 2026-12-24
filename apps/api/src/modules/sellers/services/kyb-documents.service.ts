import { Inject, Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import type {
  AttachKybDocumentInput,
  ComplianceLicenceDto,
  KybDocumentDto,
  SignedAssetUrlDto,
  UpsertComplianceLicenceInput,
} from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import { notFound } from '../../../common/errors/api.exception';
import { AuditService } from '../../../infrastructure/platform/audit.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { PRIVATE_DOCUMENT_STORAGE, PRIVATE_URL_TTL_SEC, type PrivateDocumentStoragePort } from '../../catalog/storage/storage.ports';
import { toKybDocumentDto, toLicenceDto } from '../sellers.mappers';
import { conflict, invalidState, isUniqueViolation, issue, unprocessable } from '../shared/http';
import { iso } from '../shared/values';

const CLOSED_STATES = new Set(['SUSPENDED', 'OFFBOARDED']);

/** KYB documents and category licences (Plan 02 §3.1 steps 2 and 4). Files live in the private bucket. */
@Injectable()
export class KybDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(PRIVATE_DOCUMENT_STORAGE) private readonly storage: PrivateDocumentStoragePort,
  ) {}

  async list(organisationId: string): Promise<KybDocumentDto[]> {
    const documents = await this.prisma.kybDocument.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' } });
    return documents.map(toKybDocumentDto);
  }

  async attach(tenant: TenantContext, input: AttachKybDocumentInput, requestId: string): Promise<KybDocumentDto> {
    await this.assertOpen(tenant.organisationId);
    await this.assertPrivateUpload(tenant.organisationId, input.assetId, 'assetId');
    const existing = await this.prisma.kybDocument.findFirst({ where: { organisationId: tenant.organisationId, assetId: input.assetId } });
    if (existing) return toKybDocumentDto(existing);
    const document = await this.prisma.$transaction(async (tx) => {
      const created = await tx.kybDocument.create({
        data: { organisationId: tenant.organisationId, docType: input.docType, assetId: input.assetId },
      });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'kyb_document.attached',
        resourceType: 'KybDocument',
        resourceId: created.id,
        requestId,
        metadata: { docType: input.docType },
      });
      return created;
    });
    return toKybDocumentDto(document);
  }

  /** Short-lived signed URL for the owning organisation (≤ 5 min; every mint audited). */
  async documentUrl(tenant: TenantContext, documentId: string, requestId: string): Promise<SignedAssetUrlDto> {
    const document = await this.prisma.kybDocument.findFirst({
      where: { id: documentId, organisationId: tenant.organisationId },
      include: { asset: true },
    });
    if (!document) throw notFound('Document not found.');
    const signed = await this.storage.createSignedDownloadUrl(document.asset.storageKey, PRIVATE_URL_TTL_SEC);
    await this.audit.record(this.prisma, {
      actorId: tenant.userId,
      organisationId: tenant.organisationId,
      action: 'kyb_document.url_minted',
      resourceType: 'KybDocument',
      resourceId: document.id,
      requestId,
      metadata: { assetId: document.assetId, ttlSec: PRIVATE_URL_TTL_SEC },
    });
    return { url: signed.url, expiresAt: iso(signed.expiresAt) };
  }

  async listLicences(organisationId: string): Promise<ComplianceLicenceDto[]> {
    const licences = await this.prisma.complianceLicence.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' } });
    return licences.map(toLicenceDto);
  }

  /** Upsert by (type, number). Changing a verified licence's details sends it back to PENDING. */
  async upsertLicence(tenant: TenantContext, input: UpsertComplianceLicenceInput, requestId: string): Promise<ComplianceLicenceDto> {
    await this.assertOpen(tenant.organisationId);
    if (input.documentAssetId) await this.assertPrivateUpload(tenant.organisationId, input.documentAssetId, 'documentAssetId');
    if (input.validFrom && input.validUntil && Date.parse(input.validUntil) <= Date.parse(input.validFrom)) {
      throw unprocessable('The licence end date must be after its start date.', {
        issues: [issue('INVALID_VALIDITY', 'validUntil', 'validUntil must be after validFrom')],
      });
    }
    if (input.validUntil && Date.parse(input.validUntil) <= Date.now()) {
      throw unprocessable('This licence has already expired.', { issues: [issue('LICENCE_EXPIRED', 'validUntil', 'validUntil is in the past')] });
    }
    const existing = await this.prisma.complianceLicence.findUnique({
      where: { licenceType_number: { licenceType: input.licenceType, number: input.number } },
    });
    if (existing && existing.organisationId !== tenant.organisationId) {
      throw conflict('This licence number is registered to another business on HunchLabs.', { reason: 'LICENCE_ALREADY_REGISTERED' });
    }
    const fields = {
      issuedTo: input.issuedTo,
      validFrom: input.validFrom ? new Date(input.validFrom) : null,
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
      scope: (input.scope ?? {}) as Prisma.InputJsonValue,
      documentAssetId: input.documentAssetId ?? existing?.documentAssetId ?? null,
    };
    try {
      const licence = await this.prisma.$transaction(async (tx) => {
        const saved = existing
          ? await tx.complianceLicence.update({
              where: { id: existing.id },
              data: {
                ...fields,
                verificationStatus:
                  existing.verificationStatus === 'VERIFIED' &&
                  existing.issuedTo === fields.issuedTo &&
                  existing.validUntil?.getTime() === fields.validUntil?.getTime() &&
                  existing.documentAssetId === fields.documentAssetId
                    ? 'VERIFIED'
                    : 'PENDING',
              },
            })
          : await tx.complianceLicence.create({
              data: { organisationId: tenant.organisationId, licenceType: input.licenceType, number: input.number, ...fields },
            });
        await this.audit.record(tx, {
          actorId: tenant.userId,
          organisationId: tenant.organisationId,
          action: existing ? 'compliance_licence.updated' : 'compliance_licence.added',
          resourceType: 'ComplianceLicence',
          resourceId: saved.id,
          requestId,
          metadata: { licenceType: input.licenceType },
        });
        return saved;
      });
      return toLicenceDto(licence);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('This licence number is already registered.', { reason: 'LICENCE_ALREADY_REGISTERED' });
      throw error;
    }
  }

  private async assertOpen(organisationId: string): Promise<void> {
    const profile = await this.prisma.sellerProfile.findUnique({ where: { organisationId }, select: { verificationStatus: true } });
    if (!profile) throw notFound('Seller profile not found.');
    if (CLOSED_STATES.has(profile.verificationStatus)) {
      throw invalidState('This business is suspended and cannot change its documents.', { status: profile.verificationStatus });
    }
  }

  private async assertPrivateUpload(organisationId: string, assetId: string, field: string): Promise<void> {
    const asset = await this.prisma.asset.findFirst({ where: { id: assetId, organisationId } });
    const problem = !asset
      ? 'Unknown asset'
      : asset.purpose !== 'KYB_DOC' || asset.visibility !== 'PRIVATE'
        ? 'Upload the file with purpose KYB_DOC'
        : !asset.uploadCompletedAt
          ? 'The upload has not been completed'
          : asset.scanStatus !== 'CLEAN'
            ? 'The file failed the safety scan'
            : null;
    if (problem) throw unprocessable('This file cannot be attached.', { issues: [issue('INVALID_ASSET', field, problem)] });
  }
}
