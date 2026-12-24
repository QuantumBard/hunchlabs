import { Inject, Injectable, Logger } from '@nestjs/common';
import type { KycCheckKind, KycProviderPort } from '@hunchlabs/application';
import type { KycCheck, Prisma } from '@hunchlabs/database';
import { canonicalJson } from '@hunchlabs/domain';

import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { rateLimited } from '../shared/http';
import { KYC_PROVIDER } from './kyc.provider';

/** Plan 02 §11.1: provider checks are rate-limited to 5 per day per check type (per organisation). */
export const KYC_CHECKS_PER_DAY = 5;
const DAY_MS = 86_400_000;

export type KycSubjectType = 'SELLER_PROFILE' | 'PAYOUT_ACCOUNT' | 'LICENCE';

export interface RunKycCheckInput {
  organisationId: string;
  subjectType: KycSubjectType;
  subjectId: string;
  kind: KycCheckKind;
  /** Raw identifiers for the provider; never persisted. */
  payload: Record<string, string>;
  /** The identifier the check is about (PAN, GSTIN, …): stored as a keyed hash in the summary. */
  subjectValue: string;
}

/**
 * Runs a provider check and appends a `KycCheck` row (Plan 02 §3.7). The provider call happens
 * outside any database transaction; only the redacted summary, the name-match score and a keyed
 * hash of the identifier (`subjectRef`, used to tell whether a check is about the value on file)
 * are stored.
 */
@Injectable()
export class KycChecksService {
  private readonly logger = new Logger('KycChecksService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PiiHasher,
    @Inject(KYC_PROVIDER) private readonly provider: KycProviderPort,
  ) {}

  subjectRef(kind: KycCheckKind, value: string): string {
    return this.hasher.hash(`kyc:${kind}:${value}`).slice(0, 32);
  }

  async run(input: RunKycCheckInput): Promise<KycCheck> {
    const since = new Date(Date.now() - DAY_MS);
    const recent = await this.prisma.kycCheck.count({
      where: { organisationId: input.organisationId, checkType: input.kind, performedAt: { gte: since } },
    });
    if (recent >= KYC_CHECKS_PER_DAY) {
      throw rateLimited(`You can run ${KYC_CHECKS_PER_DAY} ${input.kind} checks a day. Try again tomorrow.`, {
        checkType: input.kind,
        limit: KYC_CHECKS_PER_DAY,
      });
    }

    let result: Awaited<ReturnType<KycProviderPort['verify']>>;
    try {
      result = await this.provider.verify({ kind: input.kind, payload: input.payload });
    } catch (error) {
      this.logger.warn(`KYC provider ${this.provider.provider} failed for ${input.kind}: ${(error as Error).message}`);
      result = { status: 'ERROR', providerRef: null, nameMatchScore: null, summary: { error: 'PROVIDER_EXCEPTION' } };
    }

    const summary = sanitiseSummary(result.summary);
    return this.prisma.kycCheck.create({
      data: {
        organisationId: input.organisationId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        checkType: input.kind,
        provider: this.provider.provider,
        providerRef: result.providerRef,
        status: result.status,
        nameMatchScore: result.nameMatchScore,
        resultSummary: { ...summary, subjectRef: this.subjectRef(input.kind, input.subjectValue) } as Prisma.InputJsonValue,
        requestHash: this.hasher.hash(`kyc-request:${input.kind}:${canonicalJson(input.payload)}`),
      },
    });
  }

  /** Latest check of a kind whose `subjectRef` matches the given identifier. */
  async latestFor(organisationId: string, kind: KycCheckKind, value: string | null): Promise<KycCheck | null> {
    if (!value) return null;
    const ref = this.subjectRef(kind, value);
    const checks = await this.prisma.kycCheck.findMany({
      where: { organisationId, checkType: kind },
      orderBy: { performedAt: 'desc' },
      take: 20,
    });
    return checks.find((check) => (check.resultSummary as Record<string, unknown> | null)?.subjectRef === ref) ?? null;
  }

  async list(organisationId: string): Promise<KycCheck[]> {
    return this.prisma.kycCheck.findMany({
      where: { organisationId },
      orderBy: { performedAt: 'desc' },
      take: 50,
    });
  }
}

const RAW_IDENTIFIER = /^(?:[A-Z]{5}\d{4}[A-Z]|\d{9,18}|\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])$/;

/** Keeps primitive values only and drops anything that looks like a raw PAN, GSTIN or account number. */
export function sanitiseSummary(summary: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'subjectRef') continue;
    if (value === null || typeof value === 'number' || typeof value === 'boolean') clean[key] = value;
    else if (typeof value === 'string') clean[key] = RAW_IDENTIFIER.test(value) ? '[redacted]' : value.slice(0, 200);
  }
  return clean;
}
