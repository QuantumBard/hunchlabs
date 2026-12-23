import type { TenantContext } from '@hunchlabs/auth';
import type { CampaignState } from '@hunchlabs/domain';

export interface OutboxRecordInput {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

export interface AuditLogInput {
  actorId: string | null;
  organisationId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string;
  metadata?: Record<string, unknown>;
}

export interface OutboxPort {
  append(input: OutboxRecordInput): Promise<void>;
}

export interface AuditLogPort {
  record(input: AuditLogInput): Promise<void>;
}

export interface TransactionContext {
  outbox: OutboxPort;
  auditLogs: AuditLogPort;
}

export interface UnitOfWorkPort {
  runInTransaction<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T>;
}

export interface CampaignSummaryRecord {
  id: string;
  organisationId: string;
  projectId: string;
  name: string;
  status: CampaignState;
  currentVersionId: string | null;
}

export interface CampaignRepositoryPort {
  findByIdForTenant(tenant: TenantContext, campaignId: string): Promise<CampaignSummaryRecord | null>;
  updateStatusForTenant(
    tenant: TenantContext,
    campaignId: string,
    status: CampaignState,
  ): Promise<void>;
}

export interface StorageSignedUploadInput {
  organisationId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface StoragePort {
  createSignedUploadUrl(input: StorageSignedUploadInput): Promise<{
    storageKey: string;
    uploadUrl: string;
    expiresAt: string;
  }>;
  createSignedDownloadUrl(storageKey: string, ttlSeconds: number): Promise<string>;
}
