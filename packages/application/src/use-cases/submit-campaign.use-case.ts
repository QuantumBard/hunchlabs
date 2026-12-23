import type { TenantContext } from '@hunchlabs/auth';
import { assertCampaignTransition, DomainError } from '@hunchlabs/domain';
import type { CampaignRepositoryPort, UnitOfWorkPort } from '../ports.js';

export interface SubmitCampaignCommand {
  tenant: TenantContext;
  campaignId: string;
  requestId: string;
}

export class SubmitCampaignUseCase {
  constructor(
    private readonly campaigns: CampaignRepositoryPort,
    private readonly uow: UnitOfWorkPort,
  ) {}

  async execute(cmd: SubmitCampaignCommand): Promise<{ id: string; status: 'SUBMITTED' }> {
    const campaign = await this.campaigns.findByIdForTenant(cmd.tenant, cmd.campaignId);
    if (!campaign) {
      throw new DomainError('CAMPAIGN_NOT_FOUND', 'Campaign not found for this organisation.');
    }

    if (!campaign.currentVersionId) {
      throw new DomainError(
        'CAMPAIGN_VERSION_REQUIRED',
        'A published campaign version is required before submission.',
      );
    }

    assertCampaignTransition(campaign.status, 'SUBMITTED');

    await this.uow.runInTransaction(async (tx) => {
      await this.campaigns.updateStatusForTenant(cmd.tenant, cmd.campaignId, 'SUBMITTED');
      await tx.outbox.append({
        aggregateType: 'Campaign',
        aggregateId: cmd.campaignId,
        eventType: 'campaign.submitted',
        payload: {
          campaignId: cmd.campaignId,
          organisationId: cmd.tenant.organisationId,
          versionId: campaign.currentVersionId,
        },
      });
      await tx.auditLogs.record({
        actorId: cmd.tenant.userId,
        organisationId: cmd.tenant.organisationId,
        action: 'campaign.submitted',
        resourceType: 'Campaign',
        resourceId: cmd.campaignId,
        requestId: cmd.requestId,
      });
    });

    return { id: cmd.campaignId, status: 'SUBMITTED' };
  }
}
