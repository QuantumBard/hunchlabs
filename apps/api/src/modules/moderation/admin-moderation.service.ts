import { HttpStatus, Injectable } from '@nestjs/common';
import { type AuthenticatedActor, hasPlatformPermission } from '@hunchlabs/auth';
import type {
  AdminQueue,
  AdminQueueItemDto,
  AdminQueueQuery,
  AssignModerationCaseInput,
  ModerationCaseDetailDto,
  ModerationCaseDto,
  ModerationChecklistItem,
  ModerationDecisionInput,
  PageInfo,
  SignedAssetUrlDto,
} from '@hunchlabs/contracts';
import type { ModerationCase, ModerationSubjectType, Prisma } from '@hunchlabs/database';

import { ApiException, notFound } from '../../common/errors/api.exception';
import { AuditService } from '../../infrastructure/platform/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { BatchesService } from '../batches/services/batches.service';
import { toAssetDto } from '../catalog/catalog.mappers';
import { ProductsService } from '../catalog/services/products.service';
import { MediaUrls } from '../catalog/storage/media-urls.service';
import { AgreementsService } from '../sellers/services/agreements.service';
import { KybDocumentsService } from '../sellers/services/kyb-documents.service';
import { PayoutAccountsService } from '../sellers/services/payout-accounts.service';
import { SellerProfileService } from '../sellers/services/seller-profile.service';
import { badRequest, invalidState, unprocessable } from '../sellers/shared/http';
import { encodeCursor, iso, isoOrNull } from '../sellers/shared/values';
import { OPEN_CASE_STATUSES } from './core/moderation-case.service';

/** Queues served here (the rest of `adminQueueSchema` belongs to the risk/money modules). */
export const MODERATION_QUEUES = {
  'seller-kyb': 'SELLER_KYB',
  products: 'PRODUCT',
  'batch-terms': 'BATCH_TERMS',
  media: 'MEDIA',
} as const satisfies Partial<Record<AdminQueue, ModerationSubjectType>>;
export type ModerationQueue = keyof typeof MODERATION_QUEUES;

const QUEUE_OF: Readonly<Record<string, ModerationQueue>> = Object.fromEntries(
  Object.entries(MODERATION_QUEUES).map(([queue, subject]) => [subject, queue as ModerationQueue]),
);

interface StoredChecklist {
  submission?: Record<string, unknown>;
  review?: ModerationChecklistItem[];
  reasonCodes?: string[];
}

/**
 * Admin moderation (Plan 02 §4.5, §11.6): queues, case detail, assignment and decisions. A
 * decision updates the case and the subject (seller KYB, product, batch terms, media) in one
 * transaction and is audited with the staff actor.
 */
@Injectable()
export class AdminModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sellerProfiles: SellerProfileService,
    private readonly documents: KybDocumentsService,
    private readonly payouts: PayoutAccountsService,
    private readonly agreements: AgreementsService,
    private readonly products: ProductsService,
    private readonly batches: BatchesService,
    private readonly media: MediaUrls,
  ) {}

  /** Open cases, oldest SLA first. */
  async queue(actor: AuthenticatedActor, queue: ModerationQueue, query: AdminQueueQuery): Promise<{ data: AdminQueueItemDto[]; page: PageInfo }> {
    const subjectType = MODERATION_QUEUES[queue];
    const cursor = decodeQueueCursor(query.cursor);
    const now = new Date();
    const rows = await this.prisma.moderationCase.findMany({
      where: {
        subjectType,
        status: { in: [...OPEN_CASE_STATUSES] },
        ...(query.assignedToMe ? { assignedToId: actor.userId } : {}),
        ...(query.overdueOnly ? { slaDueAt: { lt: now } } : {}),
        ...(cursor ? { OR: [{ createdAt: { gt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { gt: cursor.id } }] } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: query.limit + 1,
    });
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const titles = await this.titles(items);
    const last = items[items.length - 1];
    return {
      data: items.map((row) => ({
        id: row.id,
        queue,
        subjectType: row.subjectType,
        subjectId: row.subjectId,
        organisationId: row.organisationId,
        title: titles.get(row.id) ?? row.subjectType,
        status: row.status,
        assignedToUserId: row.assignedToId,
        slaDueAt: isoOrNull(row.slaDueAt),
        createdAt: iso(row.createdAt),
      })),
      page: { nextCursor: hasMore && last ? encodeCursor(last) : null, hasMore, limit: query.limit },
    };
  }

  async detail(caseId: string): Promise<ModerationCaseDetailDto> {
    const row = await this.loadCase(caseId);
    const [organisation, subject, history] = await Promise.all([
      row.organisationId
        ? this.prisma.organisation.findUnique({ where: { id: row.organisationId }, include: { sellerProfile: { select: { verificationStatus: true, tier: true } } } })
        : Promise.resolve(null),
      this.subject(row),
      this.prisma.moderationCase.findMany({
        where: { subjectType: row.subjectType, subjectId: row.subjectId, id: { not: row.id } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    const stored = storedChecklist(row);
    return {
      ...toCaseDto(row),
      subjectVersion: row.subjectVersion,
      policyCode: row.policyCode,
      priority: row.priority,
      internalNotesRestricted: row.internalNotesRestricted,
      decidedByUserId: row.decidedById,
      closedAt: isoOrNull(row.closedAt),
      organisation:
        organisation && organisation.sellerProfile
          ? {
              id: organisation.id,
              slug: organisation.slug,
              displayName: organisation.displayName,
              status: organisation.status,
              verificationStatus: organisation.sellerProfile.verificationStatus,
              tier: organisation.sellerProfile.tier,
            }
          : null,
      submission: stored.submission ?? {},
      subject,
      history: history.map((entry) => ({
        id: entry.id,
        status: entry.status,
        decision: entry.decision,
        sellerVisibleNotes: entry.sellerVisibleNotes,
        decidedAt: isoOrNull(entry.decidedAt),
        createdAt: iso(entry.createdAt),
      })),
    };
  }

  async assign(actor: AuthenticatedActor, caseId: string, input: AssignModerationCaseInput, requestId: string): Promise<ModerationCaseDto> {
    const row = await this.loadCase(caseId);
    if (!OPEN_CASE_STATUSES.includes(row.status as (typeof OPEN_CASE_STATUSES)[number])) throw invalidState('This case is already closed.', { status: row.status });
    if (input.assigneeUserId) await this.assertModerator(input.assigneeUserId);
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.moderationCase.update({
        where: { id: caseId },
        data: { assignedToId: input.assigneeUserId, ...(input.assigneeUserId && row.status === 'OPEN' ? { status: 'IN_REVIEW' } : {}) },
      });
      if (input.assigneeUserId && row.subjectType === 'SELLER_KYB') await this.sellerProfiles.markInReview(tx, row.subjectId);
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId: row.organisationId,
        action: 'admin.moderation.assigned',
        resourceType: 'ModerationCase',
        resourceId: caseId,
        requestId,
        metadata: { subjectType: row.subjectType, subjectId: row.subjectId, assigneeUserId: input.assigneeUserId },
      });
      return next;
    });
    return toCaseDto(updated);
  }

  async decide(actor: AuthenticatedActor, caseId: string, input: ModerationDecisionInput, requestId: string): Promise<ModerationCaseDto> {
    const row = await this.loadCase(caseId);
    if (!OPEN_CASE_STATUSES.includes(row.status as (typeof OPEN_CASE_STATUSES)[number])) throw invalidState('This case has already been decided.', { status: row.status });
    if (row.subjectType === 'MEDIA' && input.decision === 'REQUEST_CHANGES') {
      throw unprocessable('Media is approved or rejected; ask for a new upload in the notes.', { issues: [{ code: 'DECISION_NOT_ALLOWED', path: ['decision'], message: 'Use APPROVE or REJECT' }] });
    }
    await this.assertNoConflictOfInterest(actor, row);
    const now = new Date();
    const stored = storedChecklist(row);

    const decided = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.moderationCase.updateMany({
        where: { id: caseId, status: { in: [...OPEN_CASE_STATUSES] } },
        data: {
          status: 'RESOLVED',
          decision: input.decision,
          checklist: { submission: stored.submission ?? {}, review: input.checklist, reasonCodes: input.reasonCodes ?? [] } as Prisma.InputJsonValue,
          sellerVisibleNotes: input.sellerVisibleNotes ?? null,
          internalNotesRestricted: input.internalNotesRestricted ?? null,
          decidedById: actor.userId,
          decidedAt: now,
          closedAt: now,
          assignedToId: row.assignedToId ?? actor.userId,
        },
      });
      if (claimed.count !== 1) throw invalidState('This case was decided by someone else. Reload it.');
      const transition = await this.applyToSubject(tx, row, input.decision, actor.userId, requestId, now);
      await this.audit.record(tx, {
        actorId: actor.userId,
        actorType: 'STAFF',
        organisationId: row.organisationId,
        action: 'admin.moderation.decided',
        resourceType: 'ModerationCase',
        resourceId: caseId,
        requestId,
        ...(input.sellerVisibleNotes ? { reason: input.sellerVisibleNotes } : {}),
        metadata: {
          subjectType: row.subjectType,
          subjectId: row.subjectId,
          decision: input.decision,
          reasonCodes: input.reasonCodes ?? [],
          failedChecks: input.checklist.filter((item) => item.result === 'FAIL').map((item) => item.code),
          ...transition,
        },
      });
      return tx.moderationCase.findUniqueOrThrow({ where: { id: caseId } });
    });
    return toCaseDto(decided);
  }

  /** ≤ 5-minute signed URL for any stored file (KYB documents, labels, evidence). Audited. */
  async assetUrl(actor: AuthenticatedActor, assetId: string, requestId: string, context: Record<string, string> = {}): Promise<SignedAssetUrlDto> {
    const asset = await this.prisma.asset.findUnique({ where: { id: assetId } });
    if (!asset || !asset.uploadCompletedAt) throw notFound('File not found.');
    if (asset.scanStatus === 'QUARANTINED') throw invalidState('This file was quarantined by the malware scan.', { reason: 'QUARANTINED' });
    const signed = await this.media.signedUrl(asset);
    await this.audit.record(this.prisma, {
      actorId: actor.userId,
      actorType: 'STAFF',
      organisationId: asset.organisationId,
      action: 'admin.asset.url_minted',
      resourceType: 'Asset',
      resourceId: asset.id,
      requestId,
      metadata: { purpose: asset.purpose, visibility: asset.visibility, expiresAt: iso(signed.expiresAt), ...context },
    });
    return { url: signed.url, expiresAt: iso(signed.expiresAt) };
  }

  /**
   * Finance reviews payouts without access to other seller files: this opens only a file attached
   * to the payout (supplier PO, spend-proof receipts) and owned by the payout's organisation.
   * Same minting and audit as `assetUrl`; KYB documents stay behind `admin.moderation:decide`.
   */
  async payoutFileUrl(actor: AuthenticatedActor, payoutId: string, assetId: string, requestId: string): Promise<SignedAssetUrlDto> {
    const payout = await this.prisma.payout.findUnique({ where: { id: payoutId }, select: { organisationId: true, evidenceAssetIds: true, spendProofAssetIds: true } });
    const attached = payout !== null && [...payout.evidenceAssetIds, ...payout.spendProofAssetIds].includes(assetId);
    const asset = attached ? await this.prisma.asset.findUnique({ where: { id: assetId }, select: { organisationId: true } }) : null;
    if (!payout || !asset || asset.organisationId !== payout.organisationId) throw notFound('File not found.');
    return this.assetUrl(actor, assetId, requestId, { payoutId });
  }

  // ---------------------------------------------------------------------------------------

  private async applyToSubject(
    tx: Prisma.TransactionClient,
    row: ModerationCase,
    decision: ModerationDecisionInput['decision'],
    actorId: string,
    requestId: string,
    now: Date,
  ): Promise<Record<string, unknown>> {
    switch (row.subjectType) {
      case 'SELLER_KYB':
        return this.sellerProfiles.applyDecision(tx, { organisationId: row.subjectId, decision, actorId, requestId, now });
      case 'PRODUCT':
        return this.products.applyDecision(tx, { productId: row.subjectId, decision, now });
      case 'BATCH_TERMS':
        return this.batches.applyDecision(tx, row.subjectId, decision);
      case 'MEDIA':
        return this.products.applyMediaDecision(tx, row.subjectId, decision === 'APPROVE' ? 'APPROVE' : 'REJECT');
      default:
        throw badRequest(`${row.subjectType} cases are not decided here.`);
    }
  }

  private async subject(row: ModerationCase): Promise<Record<string, unknown>> {
    switch (row.subjectType) {
      case 'SELLER_KYB': {
        const organisationId = row.subjectId;
        const [profile, verification, checks, documents, licences, payoutAccounts, agreements] = await Promise.all([
          this.sellerProfiles.get(organisationId),
          this.sellerProfiles.verification(organisationId),
          this.sellerProfiles.listChecks(organisationId),
          this.documents.list(organisationId),
          this.documents.listLicences(organisationId),
          this.payouts.list(organisationId),
          this.agreements.status(organisationId),
        ]);
        return { profile, checklist: verification.checklist, checks, documents, licences, payoutAccounts, agreements };
      }
      case 'PRODUCT': {
        const product = await this.products.adminDetail(row.subjectId);
        if (!product) return {};
        const category = await this.prisma.category.findUnique({ where: { id: product.categoryId }, select: { id: true, slug: true, name: true, complianceSchemaId: true, fulfilmentClass: true } });
        return { product, category };
      }
      case 'BATCH_TERMS': {
        const [batch, preview] = await Promise.all([this.batches.detail(null, row.subjectId), this.batches.preview(null, row.subjectId)]);
        return { batch, preview };
      }
      case 'MEDIA': {
        const productMedia = await this.prisma.productMedia.findUnique({ where: { id: row.subjectId }, include: { asset: true } });
        if (!productMedia) return {};
        const url = await this.media.previewUrl(productMedia.asset, productMedia.moderationStatus);
        const { asset, ...media } = productMedia;
        return { productMedia: { ...media, createdAt: iso(media.createdAt), updatedAt: iso(media.updatedAt) }, asset: toAssetDto(asset, url) };
      }
      default:
        return {};
    }
  }

  private async titles(rows: ModerationCase[]): Promise<Map<string, string>> {
    const ids = (type: string) => rows.filter((row) => row.subjectType === type).map((row) => row.subjectId);
    const [orgs, products, batches, media] = await Promise.all([
      this.prisma.organisation.findMany({ where: { id: { in: ids('SELLER_KYB') } }, select: { id: true, displayName: true } }),
      this.prisma.product.findMany({ where: { id: { in: ids('PRODUCT') } }, select: { id: true, title: true } }),
      this.prisma.batch.findMany({ where: { id: { in: ids('BATCH_TERMS') } }, select: { id: true, number: true, product: { select: { title: true } } } }),
      this.prisma.productMedia.findMany({ where: { id: { in: ids('MEDIA') } }, select: { id: true, role: true, product: { select: { title: true } } } }),
    ]);
    const bySubject = new Map<string, string>([
      ...orgs.map((org) => [org.id, `${org.displayName}: business verification`] as const),
      ...products.map((product) => [product.id, product.title] as const),
      ...batches.map((batch) => [batch.id, `${batch.product.title}: batch #${batch.number}`] as const),
      ...media.map((item) => [item.id, `${item.product.title}: ${item.role.toLowerCase().replace(/_/g, ' ')}`] as const),
    ]);
    return new Map(rows.map((row) => [row.id, bySubject.get(row.subjectId) ?? row.subjectType]));
  }

  private async loadCase(caseId: string): Promise<ModerationCase> {
    const row = await this.prisma.moderationCase.findUnique({ where: { id: caseId } });
    if (!row || !QUEUE_OF[row.subjectType]) throw notFound('Moderation case not found.');
    return row;
  }

  private async assertModerator(userId: string): Promise<void> {
    const roles = await this.prisma.platformRoleAssignment.findMany({ where: { userId, revokedAt: null }, select: { role: true } });
    if (!hasPlatformPermission(roles.map((entry) => entry.role), 'admin.moderation:decide')) {
      throw unprocessable('Assign the case to a staff member who can moderate.', { issues: [{ code: 'NOT_A_MODERATOR', path: ['assigneeUserId'], message: 'Not a moderator' }] });
    }
  }

  /** Staff never decide cases for an organisation they belong to. */
  private async assertNoConflictOfInterest(actor: AuthenticatedActor, row: ModerationCase): Promise<void> {
    if (!row.organisationId) return;
    const member = await this.prisma.membership.count({ where: { userId: actor.userId, organisationId: row.organisationId, status: 'ACTIVE' } });
    if (member > 0) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'MAKER_CHECKER_VIOLATION', 'You are a member of this organisation; another moderator must decide.');
    }
  }
}

function storedChecklist(row: Pick<ModerationCase, 'checklist' | 'decidedAt'>): StoredChecklist {
  const value = (row.checklist ?? {}) as Record<string, unknown>;
  if ('review' in value || 'submission' in value) return value as StoredChecklist;
  return { submission: value };
}

export function toCaseDto(row: ModerationCase): ModerationCaseDto {
  return {
    id: row.id,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    organisationId: row.organisationId,
    status: row.status,
    assignedToUserId: row.assignedToId,
    decision: row.decision,
    sellerVisibleNotes: row.sellerVisibleNotes,
    checklist: storedChecklist(row).review ?? [],
    slaDueAt: isoOrNull(row.slaDueAt),
    decidedAt: isoOrNull(row.decidedAt),
    createdAt: iso(row.createdAt),
  };
}

function decodeQueueCursor(cursor: string | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const [at, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const createdAt = at ? new Date(at) : null;
  if (!createdAt || Number.isNaN(createdAt.getTime()) || !id || !/^[0-9a-f-]{36}$/i.test(id)) throw badRequest('The cursor is invalid.');
  return { createdAt, id };
}
