import { Injectable } from '@nestjs/common';
import type { TenantContext } from '@hunchlabs/auth';
import type { AcceptAgreementInput, AgreementAcceptanceDto, SellerAgreementCode, SellerAgreementStatusDto } from '@hunchlabs/contracts';

import { AuditService } from '../../../infrastructure/platform/audit.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { toAgreementDto } from '../sellers.mappers';
import { conflict } from '../shared/http';
import { CURRENT_SELLER_AGREEMENT_VERSIONS } from './verification-checklist';

export interface AcceptanceEvidence {
  ipHash: string;
  userAgentHash: string;
}

/** Seller agreements (Plan 02 §3.1 step 6). Acceptances are append-only. */
@Injectable()
export class AgreementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async status(organisationId: string): Promise<SellerAgreementStatusDto[]> {
    const acceptances = await this.prisma.agreementAcceptance.findMany({ where: { organisationId }, orderBy: { acceptedAt: 'desc' } });
    return (Object.entries(CURRENT_SELLER_AGREEMENT_VERSIONS) as Array<[SellerAgreementCode, string]>).map(([code, currentVersion]) => {
      const current = acceptances.find((a) => a.documentCode === code && a.documentVersion === currentVersion);
      return { code, currentVersion, acceptance: current ? toAgreementDto(current) : null };
    });
  }

  async accept(
    tenant: TenantContext,
    code: SellerAgreementCode,
    input: AcceptAgreementInput,
    evidence: AcceptanceEvidence,
    requestId: string,
  ): Promise<AgreementAcceptanceDto> {
    const currentVersion = CURRENT_SELLER_AGREEMENT_VERSIONS[code];
    if (input.documentVersion !== currentVersion) {
      throw conflict('This agreement has a newer version. Reload and review it before accepting.', {
        reason: 'AGREEMENT_VERSION_MISMATCH',
        currentVersion,
      });
    }
    const existing = await this.prisma.agreementAcceptance.findFirst({
      where: { organisationId: tenant.organisationId, userId: tenant.userId, documentCode: code, documentVersion: currentVersion },
    });
    if (existing) return toAgreementDto(existing);
    const acceptance = await this.prisma.$transaction(async (tx) => {
      const created = await tx.agreementAcceptance.create({
        data: {
          userId: tenant.userId,
          organisationId: tenant.organisationId,
          documentCode: code,
          documentVersion: currentVersion,
          ipHash: evidence.ipHash,
          userAgentHash: evidence.userAgentHash,
        },
      });
      await this.audit.record(tx, {
        actorId: tenant.userId,
        organisationId: tenant.organisationId,
        action: 'seller_agreement.accepted',
        resourceType: 'AgreementAcceptance',
        resourceId: created.id,
        requestId,
        metadata: { documentCode: code, documentVersion: currentVersion, role: tenant.role },
      });
      return created;
    });
    return toAgreementDto(acceptance);
  }
}
