import { describe, expect, it } from 'vitest';
import { hasOrganisationPermission, PERMISSIONS } from '@hunchlabs/auth';
import { HUNCHLABS_COLORS, HUNCHLABS_TYPOGRAPHY } from '@hunchlabs/design-tokens';
import { formatInrMinor } from '@hunchlabs/ui';
import {
  computeCampaignEstimateInr,
  createDemoCampaignDraft,
  createDemoProject,
  createInitialDemoSnapshot,
  transitionDemoCampaignStatus,
} from '@/lib/mock-service';

describe('HunchLabs Design Tokens & UI Utilities', () => {
  it('exposes canonical Obsidian + Signal Red palette and Inter typography', () => {
    expect(HUNCHLABS_COLORS.obsidian).toBe('#08090B');
    expect(HUNCHLABS_COLORS.carbon).toBe('#121418');
    expect(HUNCHLABS_COLORS.signalRed).toBe('#E53935');
    expect(HUNCHLABS_TYPOGRAPHY.fontFamilySans).toContain('Inter');
  });

  it('formats INR minor units accurately', () => {
    expect(formatInrMinor(49900)).toBe('₹499');
    expect(formatInrMinor(1829000)).toBe('₹18,290');
    expect(formatInrMinor(0, { showZeroAsFree: true })).toBe('Free');
  });
});

describe('HunchLabs Workspace Mock Service & Domain Rules', () => {
  it('creates a project and campaign draft cleanly and updates counts', () => {
    const initial = createInitialDemoSnapshot();
    expect(initial.isIllustrativeDemo).toBe(true);

    const { snapshot: afterProject, project } = createDemoProject(initial, {
      name: 'Protein Ragi Bites',
      stage: 'IDEA',
      categoryLabel: 'Food & snacks',
      problemStatement: 'Evening snackers want high-protein whole-grain options.',
    });
    expect(afterProject.projects.length).toBe(initial.projects.length + 1);
    expect(project.campaignCount).toBe(0);

    const { snapshot: afterCampaign, campaign } = createDemoCampaignDraft(afterProject, project.id, {
      name: 'Ragi Bites — BYOA Concept Test',
      objective: 'CONCEPT_TEST',
      researchMethod: 'SURVEY',
      recruitmentSource: 'BYOA',
      targetCompletes: 50,
    });
    expect(campaign.status).toBe('DRAFT');
    const updatedProj = afterCampaign.projects.find((p) => p.id === project.id);
    expect(updatedProj?.campaignCount).toBe(1);
  });

  it('enforces campaign state machine transitions', () => {
    const initial = createInitialDemoSnapshot();
    const { snapshot: withDraft, campaign } = createDemoCampaignDraft(
      initial,
      initial.projects[0]!.id,
      {
        name: 'Draft Transition Test',
        objective: 'PRICE_ACCEPTANCE',
        researchMethod: 'SURVEY',
        recruitmentSource: 'BYOA',
        targetCompletes: 30,
      },
    );

    const submitted = transitionDemoCampaignStatus(withDraft, campaign.id, 'SUBMITTED', 'Submitted');
    expect(submitted.campaigns.find((c) => c.id === campaign.id)?.status).toBe('SUBMITTED');

    expect(() =>
      transitionDemoCampaignStatus(withDraft, campaign.id, 'LIVE', 'Invalid jump'),
    ).toThrow();
  });

  it('calculates separated BYOA vs Panel INR estimates with 18% GST', () => {
    const byoa = computeCampaignEstimateInr({ recruitmentSource: 'BYOA', targetCompletes: 100 });
    expect(byoa.serviceFeeMinor).toBe(49900);
    expect(byoa.incentiveMinor).toBe(0);
    expect(byoa.gstMinor).toBe(Math.round(49900 * 0.18));

    const panel = computeCampaignEstimateInr({
      recruitmentSource: 'HUNCHLABS_PANEL',
      targetCompletes: 100,
    });
    expect(panel.serviceFeeMinor).toBe(350000);
    expect(panel.incentiveMinor).toBe(400000);
    expect(panel.panelRecruitmentMinor).toBe(200000);
    expect(panel.totalMinor).toBe(panel.subtotalMinor + panel.gstMinor);
  });

  it('enforces RBAC role permissions accurately', () => {
    expect(hasOrganisationPermission('OWNER', PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasOrganisationPermission('RESEARCHER', PERMISSIONS.CAMPAIGN_WRITE)).toBe(true);
    expect(hasOrganisationPermission('RESEARCHER', PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasOrganisationPermission('ANALYST', PERMISSIONS.REPORT_EXPORT)).toBe(true);
    expect(hasOrganisationPermission('ANALYST', PERMISSIONS.CAMPAIGN_WRITE)).toBe(false);
    expect(hasOrganisationPermission('VIEWER', PERMISSIONS.REPORT_EXPORT)).toBe(false);
  });
});
