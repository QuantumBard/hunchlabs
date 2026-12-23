import type { CreateCampaignInput, CreateProjectInput, OrganisationRole } from '@hunchlabs/contracts';
import { assertCampaignTransition } from '@hunchlabs/domain';
import type {
  CampaignRecord,
  ExperimentQuestionBlock,
  ProjectWithSummary,
  WorkspaceSnapshot,
} from './demo-types';

const STORAGE_KEY = 'hunchlabs_web_demo_state_v1';

const DEFAULT_ORG_ID = '11111111-1111-4111-8111-111111111111';
const SANDBOX_ORG_ID = '11111111-1111-4111-8111-222222222222';
const PROJECT_MILLET_ID = '33333333-3333-4333-8333-111111111111';
const PROJECT_OAT_ID = '33333333-3333-4333-8333-222222222222';
const PROJECT_JOWAR_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_COHORT_B_ID = '44444444-4444-4444-8444-111111111111';
const CAMPAIGN_COHORT_A_ID = '44444444-4444-4444-8444-222222222222';

export const SAMPLE_QUESTIONS: ExperimentQuestionBlock[] = [
  {
    id: 'q-1',
    key: 'dispatch_zone_screener',
    type: 'SINGLE_CHOICE',
    title: 'Which whole-order dispatch hub are you reserving this pre-order batch for?',
    required: true,
    randomiseOptions: true,
    isScreener: true,
    skipRuleSummary: 'If answer = "Outside serviceable hubs" -> Unavailable (End-screen B)',
    options: [
      { key: 'bengaluru_hub', label: 'Bengaluru / Karnataka hub (Roasted Millet 10-pack)' },
      { key: 'mumbai_pune_hub', label: 'Mumbai & Pune hub (Whole-order batch)' },
      { key: 'none', label: 'Outside serviceable hubs' },
    ],
  },
  {
    id: 'q-2',
    key: 'pack_variant_choice',
    type: 'IMAGE_CHOICE',
    title: 'Select your first-batch whole-order carton format:',
    required: true,
    options: [
      { key: 'variant_a', label: 'Variant A · Matte Kraft 10×60g Box', imageUrl: '/images/3d_millet_pouch.jpg' },
      { key: 'variant_b', label: 'Variant B · Assorted Tasting Case', imageUrl: '/images/3d_validation_cube.jpg' },
    ],
  },
  {
    id: 'q-3',
    key: 'preorder_value_tier',
    type: 'PRICE_TEST',
    title: 'Select your pre-order value tier for the whole-order batch:',
    required: true,
    options: [
      { key: 'inr_490', label: '₹490 (10-pack Starter Carton)' },
      { key: 'inr_940', label: '₹940 (20-pack Family Case)' },
      { key: 'inr_2250', label: '₹2,250 (50-pack Pantry Lot)' },
    ],
  },
  {
    id: 'q-4',
    key: 'dispatch_instructions',
    type: 'SHORT_TEXT',
    title: 'Any whole-order delivery or batch packaging instructions for the seller?',
    required: false,
  },
];

export function createInitialDemoSnapshot(): WorkspaceSnapshot {
  const nowIso = '2026-12-14T10:30:00.000Z';
  return {
    isIllustrativeDemo: true,
    session: {
      authenticated: true,
      userId: '22222222-2222-4222-8222-111111111111',
      name: 'Aarav Mehta',
      emailOrPhone: 'aarav@korafoods.in',
      activeOrganisationId: DEFAULT_ORG_ID,
      activeRole: 'OWNER',
      activeAccountType: 'SELLER',
      hasBuyerAccount: true,
      hasSellerAccount: true,
      onboardingCompleted: true,
      mfaEnabled: true,
    },
    organisations: [
      {
        id: DEFAULT_ORG_ID,
        name: 'Kora Foods Lab',
        slug: 'kora-foods-lab',
        organisationType: 'D2C_BRAND',
        verificationStatus: 'VERIFIED',
        createdAt: nowIso,
      },
      {
        id: SANDBOX_ORG_ID,
        name: 'Personal Sandbox',
        slug: 'personal-sandbox',
        organisationType: 'INDIVIDUAL',
        verificationStatus: 'UNVERIFIED',
        createdAt: nowIso,
      },
    ],
    projects: [
      {
        id: PROJECT_MILLET_ID,
        organisationId: DEFAULT_ORG_ID,
        name: 'Baked Millet Chips (60g)',
        slug: 'baked-millet-chips-60g',
        categoryId: null,
        categoryLabel: 'Food & snacks',
        stage: 'PROTOTYPE',
        status: 'ACTIVE',
        targetCustomer: 'Metro D2C & quick-commerce pre-order buyers',
        problemStatement: 'First co-packing batch requires ₹2,45,000 Assured Batch Capital before starting production.',
        hypothesis:
          '500 pre-order cartons at ₹490 lock ₹2,45,000 Assured Batch Capital for whole-order dispatch.',
        competitorContext: 'Co-packing MOQ: 500 cartons · Dispatch window: 14 days after batch lock',
        ownerName: 'Aarav M.',
        campaignCount: 2,
        thumbnailUrl: '/images/3d_millet_pouch.jpg',
        createdAt: nowIso,
        updatedAt: '2026-12-14T12:10:00.000Z',
      },
      {
        id: PROJECT_OAT_ID,
        organisationId: DEFAULT_ORG_ID,
        name: 'Cold-Brew Oat Concentrate',
        slug: 'cold-brew-oat-concentrate',
        categoryId: null,
        categoryLabel: 'Beverages',
        stage: 'IDEA',
        status: 'ACTIVE',
        targetCustomer: 'Metro remote workers & office pantries',
        problemStatement: 'Bottling first batch requires ₹2,50,000 Assured Batch Capital to cover glass MOQs.',
        hypothesis: '4×500ml family cases at ₹950 reach ₹2,50,000 Batch Capital for consolidated dispatch.',
        competitorContext: 'Cold-chain batch MOQ: 265 whole-order cases',
        ownerName: 'Aarav M.',
        campaignCount: 1,
        createdAt: nowIso,
        updatedAt: '2026-12-11T09:00:00.000Z',
      },
      {
        id: PROJECT_JOWAR_ID,
        organisationId: DEFAULT_ORG_ID,
        name: 'Jowar Masala Puff (12-Pack Case)',
        slug: 'jowar-masala-puff-30',
        categoryId: null,
        categoryLabel: 'Food & snacks',
        stage: 'IDEA',
        status: 'ACTIVE',
        targetCustomer: 'Campus & retail kiosk wholesale buyers',
        problemStatement: 'First extrusion run needs ₹1,80,000 Assured Batch Capital for whole-order dispatch.',
        hypothesis: '₹360 per 12-pack carton across 500 pre-orders secures the opening batch.',
        ownerName: 'Priya N.',
        campaignCount: 0,
        createdAt: nowIso,
        updatedAt: '2026-12-09T14:20:00.000Z',
      },
    ],
    campaigns: [
      {
        id: CAMPAIGN_COHORT_B_ID,
        projectId: PROJECT_MILLET_ID,
        organisationId: DEFAULT_ORG_ID,
        name: 'Baked Millet Chips — First Batch B',
        objective: 'PACKAGING_TEST',
        hypothesis:
          'Lock ₹2,45,000 Assured Batch Capital across 200 whole-order cartons before co-packing dispatch.',
        recruitmentSource: 'HUNCHLABS_PANEL',
        status: 'CHANGES_REQUESTED',
        targetCompletes: 200,
        achievedCompletes: 142,
        estimatedMinutes: 3,
        incentivePerCompleteMinor: 4000,
        reviewerNotes: [
          '1. Clarify master-carton unit count (10×60g packs) on Pouch_Variant_A.jpg for whole-order dispatch.',
          '2. Confirm pre-order value (₹490/carton) and 14-day batch dispatch window in the buyer protection notice.',
        ],
        activeVersionId: '55555555-5555-4555-8555-111111111112',
        versions: [
          {
            id: '55555555-5555-4555-8555-111111111111',
            versionLabel: 'v2.0',
            status: 'PUBLISHED',
            publishedAt: '2026-12-04T09:00:00.000Z',
            questions: SAMPLE_QUESTIONS,
          },
          {
            id: '55555555-5555-4555-8555-111111111112',
            versionLabel: 'v2.1',
            status: 'DRAFT',
            questions: SAMPLE_QUESTIONS,
          },
        ],
        audience: {
          schemaVersion: 1,
          match: 'all',
          rules: [
            { field: 'stateCode', operator: 'in', value: ['KA', 'MH'] },
            { field: 'ageBand', operator: 'in', value: ['22_29', '30_39'] },
            { field: 'language', operator: 'in', value: ['English', 'Hindi'] },
          ],
          quotas: [
            {
              field: 'cityId',
              buckets: [
                { value: 'Bengaluru', target: 80 },
                { value: 'Mumbai', target: 70 },
                { value: 'Pune', target: 50 },
              ],
            },
          ],
        },
        assets: [
          {
            id: 'asset-1',
            fileName: 'Pouch_Variant_A.jpg',
            sizeLabel: '1.2 MB · 3D Render',
            kind: 'IMAGE',
            previewUrl: '/images/3d_millet_pouch.jpg',
            scanStatus: 'CLEAN',
          },
          {
            id: 'asset-2',
            fileName: 'Pack_Video_30s.mp4',
            sizeLabel: '8.4 MB · Video',
            kind: 'VIDEO',
            scanStatus: 'FAILED',
            errorMessage: 'Upload interrupted · Network timeout',
          },
        ],
        rightsDeclared: true,
        disclosureConfirmed: true,
        activity: [
          {
            id: 'act-1',
            timestampLabel: 'Today, 14:20 IST',
            actor: 'Batch Ops Team',
            message: 'Changes requested by batch underwriting team (Carton & dispatch clarity).',
            highlight: true,
          },
          {
            id: 'act-2',
            timestampLabel: 'Today, 11:05 IST',
            actor: 'System',
            message: 'Pre-order batch moved to In review.',
          },
          {
            id: 'act-3',
            timestampLabel: 'Today, 10:42 IST',
            actor: 'Aarav Mehta',
            message: 'Submitted by Aarav Mehta (Batch Terms v2.1).',
          },
        ],
        updatedAt: '2026-12-14T08:50:00.000Z',
      },
      {
        id: CAMPAIGN_COHORT_A_ID,
        projectId: PROJECT_MILLET_ID,
        organisationId: DEFAULT_ORG_ID,
        name: 'Batch A — Whole-Order Pre-order',
        objective: 'PRICE_ACCEPTANCE',
        hypothesis: '200 whole-order cartons at ₹490 secure ₹98,000+ initial batch capital for dispatch.',
        recruitmentSource: 'MIXED',
        status: 'LIVE',
        targetCompletes: 200,
        achievedCompletes: 142,
        estimatedMinutes: 3,
        incentivePerCompleteMinor: 4000,
        reviewerNotes: [],
        activeVersionId: '55555555-5555-4555-8555-222222222221',
        versions: [
          {
            id: '55555555-5555-4555-8555-222222222221',
            versionLabel: 'v1.0',
            status: 'PUBLISHED',
            publishedAt: '2026-12-01T08:00:00.000Z',
            questions: SAMPLE_QUESTIONS,
          },
        ],
        audience: {
          schemaVersion: 1,
          match: 'all',
          rules: [{ field: 'stateCode', operator: 'in', value: ['KA', 'MH', 'DL'] }],
          quotas: [
            {
              field: 'cityId',
              buckets: [
                { value: 'Bengaluru', target: 80 },
                { value: 'Mumbai', target: 65 },
                { value: 'Delhi NCR', target: 55 },
              ],
            },
          ],
        },
        assets: [
          {
            id: 'asset-a1',
            fileName: 'Pouch_Variant_A.jpg',
            sizeLabel: '1.2 MB · 3D Render',
            kind: 'IMAGE',
            previewUrl: '/images/3d_millet_pouch.jpg',
            scanStatus: 'CLEAN',
          },
        ],
        rightsDeclared: true,
        disclosureConfirmed: true,
        activity: [
          {
            id: 'act-a1',
            timestampLabel: '01 Dec, 10:00 IST',
            actor: 'Aarav Mehta',
            message: 'Pre-order batch opened after escrow setup & underwriting approval.',
            highlight: true,
          },
        ],
        updatedAt: '2026-12-07T16:00:00.000Z',
      },
    ],
    reports: [
      {
        id: 'rep-21',
        campaignId: CAMPAIGN_COHORT_A_ID,
        campaignName: 'Baked Millet Chips — First-Batch Dispatch Ledger',
        versionLabel: 'v2.1 (07 Dec · Current)',
        status: 'READY',
        generatedAt: '2026-12-07T18:00:00.000Z',
        samplePassed: 142,
        targetSample: 200,
        sourceLabel: 'Buyer Network (118) + Direct Pre-orders (24)',
        decisionFraming: 'ITERATE',
        summaryText:
          '142 verified whole-order commitments (₹69,580 of ₹98,000 Assured Batch Capital target) locked across Bengaluru, Mumbai, and Delhi NCR. Variant A (10×60g Matte Kraft Box, 58%) leads buyer orders; 58 more cartons unlock 100% first-batch manufacturing and whole-order dispatch.',
        methodologyNote:
          'Consolidated pre-order ledger across Bengaluru, Mumbai, and Delhi NCR dispatch hubs. 12 / 154 unverified or duplicate reservations were excluded before calculating Assured Batch Capital.',
        limitations: [
          'Delhi NCR hub (32 cartons) can be consolidated with Mumbai master-carton freight if below 40 units.',
          'Buyer protection escrow holds ₹40/slot until whole-order dispatch tracking is uploaded.',
          'First-batch production starts once 200/200 whole-order cartons are confirmed in escrow.',
        ],
        nextExperiment:
          'Convert remaining 58 cartons via 20-pack Family Case bundles (₹940) to lock 100% Assured Batch Capital and trigger dispatch.',
        isIllustrativeDemo: true,
      },
      {
        id: 'rep-20',
        campaignId: CAMPAIGN_COHORT_A_ID,
        campaignName: 'Baked Millet Chips — Mid-Batch Capital Snapshot',
        versionLabel: 'v2.0 (04 Dec · Interim)',
        status: 'READY',
        generatedAt: '2026-12-04T18:00:00.000Z',
        samplePassed: 84,
        targetSample: 200,
        sourceLabel: 'Buyer Network (84)',
        decisionFraming: 'TEST_FURTHER',
        summaryText:
          'Mid-batch checkpoint at 84 verified cartons (₹41,160 locked) showed strong demand for Variant A (56%) with ₹490 emerging as the anchor pre-order carton value.',
        methodologyNote: 'Interim batch snapshot prior to direct waitlist pre-order merge.',
        limitations: ['Under target 200-carton Assured Batch Capital floor; keep pre-orders open before starting co-packing.'],
        nextExperiment: 'Continue pre-order collection to 200 cartons across all three dispatch hubs.',
        isIllustrativeDemo: true,
      },
    ],
    teamMembers: [
      {
        id: 'tm-1',
        name: 'Aarav Mehta',
        email: 'aarav@korafoods.in',
        role: 'OWNER',
        status: 'ACTIVE',
        lastActiveLabel: 'Just now',
      },
      {
        id: 'tm-2',
        name: 'Ananya Kulkarni',
        email: 'ananya@korafoods.in',
        role: 'ADMIN',
        status: 'ACTIVE',
        lastActiveLabel: '2 hrs ago',
      },
      {
        id: 'tm-3',
        name: 'Meera Nair',
        email: 'meera@korafoods.in',
        role: 'RESEARCHER',
        status: 'ACTIVE',
        lastActiveLabel: 'Yesterday',
      },
      {
        id: 'tm-4',
        name: 'Kabir Sen',
        email: 'kabir@korafoods.in',
        role: 'ANALYST',
        status: 'INVITED',
        lastActiveLabel: 'Pending invite',
      },
    ],
    availableCredits: 180,
    incentiveEscrowMinor: 800000,
    platformFeeMtdMinor: 350000,
    monthlyQuotaUsed: 142,
    monthlyQuotaLimit: 300,
    gstin: '29AABCK4821L1Z5',
    creditLedger: [
      {
        id: 'cl-1',
        dateLabel: '05 Dec',
        type: 'Usage',
        amountCredits: -120,
        balanceAfter: 180,
        reference: 'CMP-B2',
        status: 'Settled',
      },
      {
        id: 'cl-2',
        dateLabel: '01 Dec',
        type: 'Purchase',
        amountCredits: 250,
        balanceAfter: 300,
        reference: 'INV-0842',
        status: 'Settled',
      },
      {
        id: 'cl-3',
        dateLabel: '24 Nov',
        type: 'Adjustment',
        amountCredits: 15,
        balanceAfter: 50,
        reference: 'QA-REFUND',
        status: 'Settled',
      },
      {
        id: 'cl-4',
        dateLabel: '01 Nov',
        type: 'Expiry',
        amountCredits: -10,
        balanceAfter: 35,
        reference: 'EXP-2025',
        status: 'Closed',
      },
    ],
    invoices: [
      {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-0842',
        dateLabel: '01 Dec 2026',
        subtotalMinor: 1750000,
        gstMinor: 315000,
        status: 'Paid',
      },
      {
        id: 'inv-2',
        invoiceNumber: 'INV-2026-0791',
        dateLabel: '01 Nov 2026',
        subtotalMinor: 499900,
        gstMinor: 90000,
        status: 'Paid',
      },
    ],
    respondentStudies: [
      {
        id: 'study-millet-60g',
        title: 'Baked Millet Chips — First-Batch Whole-Order Pre-order',
        sponsorName: 'Kora Foods Lab (Batch #01)',
        topic: '₹490 whole-order 10-pack carton · Assured Batch Capital goal: ₹98,000',
        estimatedMinutes: 3,
        incentiveMinor: 4000,
        recruitmentSource: 'HUNCHLABS_PANEL',
        eligibilitySummary: 'Bengaluru, Mumbai, or Delhi NCR dispatch hubs (14-day batch release)',
        consentNoticeVersion: 'batch-terms-v1.0',
        waitlistDisclosure:
          'Your pre-order commitment stays protected in escrow until the seller reaches 100% Assured Batch Capital to start first-batch production and whole-order dispatch.',
        questions: SAMPLE_QUESTIONS,
        status: 'ELIGIBLE',
      },
      {
        id: 'study-cold-brew-byoa',
        title: 'Cold-Brew Oat Concentrate — First-Batch Pre-order',
        sponsorName: 'Kora Foods Lab (Direct Buyer Link)',
        topic: '4×500ml family case at ₹950 · Whole-order cold-chain dispatch',
        estimatedMinutes: 2,
        incentiveMinor: 0,
        recruitmentSource: 'BYOA',
        eligibilitySummary: 'Direct seller buyer link (escrow-protected whole-order batch)',
        consentNoticeVersion: 'batch-terms-v1.0',
        waitlistDisclosure: 'Funds are held strictly for Batch #01 whole-order dispatch; automatic refund if batch target is unmet.',
        questions: SAMPLE_QUESTIONS.slice(0, 3),
        status: 'ELIGIBLE',
      },
    ],
    respondentParticipations: [
      {
        id: 'part-prev-1',
        studyId: 'study-past-01',
        studyTitle: 'Everyday Skincare Serum — First-Batch 3-Pack',
        status: 'ACCEPTED',
        incentiveStatus: 'PAID',
        incentiveMinor: 5000,
        submittedAt: '2026-12-03T11:15:00.000Z',
        receiptId: 'RCPT-88412',
        consentCapturedAt: '2026-12-03T11:10:00.000Z',
      },
    ],
  };
}

export function loadDemoSnapshot(): WorkspaceSnapshot {
  if (typeof window === 'undefined') {
    return createInitialDemoSnapshot();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialDemoSnapshot();
    const parsed = JSON.parse(raw) as WorkspaceSnapshot;
    if (!parsed || !Array.isArray(parsed.projects) || !Array.isArray(parsed.campaigns)) {
      return createInitialDemoSnapshot();
    }
    return parsed;
  } catch {
    return createInitialDemoSnapshot();
  }
}

export function saveDemoSnapshot(snapshot: WorkspaceSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in private browsing modes.
  }
}

export function resetDemoSnapshot(): WorkspaceSnapshot {
  const fresh = createInitialDemoSnapshot();
  saveDemoSnapshot(fresh);
  return fresh;
}

export function createDemoProject(
  snapshot: WorkspaceSnapshot,
  input: CreateProjectInput & { categoryLabel?: string; competitorContext?: string },
): { snapshot: WorkspaceSnapshot; project: ProjectWithSummary } {
  const id = crypto.randomUUID();
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const now = new Date().toISOString();
  const project: ProjectWithSummary = {
    id,
    organisationId: snapshot.session.activeOrganisationId,
    name: input.name,
    slug: slug || `project-${id.slice(0, 6)}`,
    categoryId: input.categoryId ?? null,
    categoryLabel: input.categoryLabel ?? 'Food & snacks',
    stage: input.stage ?? 'IDEA',
    status: 'ACTIVE',
    targetCustomer: input.targetCustomer ?? null,
    problemStatement: input.problemStatement ?? null,
    hypothesis: input.hypothesis ?? null,
    ...(input.competitorContext ? { competitorContext: input.competitorContext } : {}),
    ownerName: snapshot.session.name,
    campaignCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const next: WorkspaceSnapshot = {
    ...snapshot,
    projects: [project, ...snapshot.projects],
  };
  saveDemoSnapshot(next);
  return { snapshot: next, project };
}

export function createDemoCampaignDraft(
  snapshot: WorkspaceSnapshot,
  projectId: string,
  input: CreateCampaignInput & { hypothesis?: string },
): { snapshot: WorkspaceSnapshot; campaign: CampaignRecord } {
  const id = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const campaign: CampaignRecord = {
    id,
    projectId,
    organisationId: snapshot.session.activeOrganisationId,
    name: input.name,
    objective: input.objective,
    hypothesis: input.hypothesis ?? 'Lock Assured Batch Capital via INR whole-order pre-orders.',
    recruitmentSource: input.recruitmentSource ?? 'BYOA',
    status: 'DRAFT',
    targetCompletes: input.targetCompletes,
    achievedCompletes: 0,
    estimatedMinutes: 3,
    incentivePerCompleteMinor: input.recruitmentSource === 'BYOA' ? 0 : 4000,
    reviewerNotes: [],
    activeVersionId: versionId,
    versions: [
      {
        id: versionId,
        versionLabel: 'v1.0',
        status: 'DRAFT',
        questions: SAMPLE_QUESTIONS,
      },
    ],
    audience: {
      schemaVersion: 1,
      match: 'all',
      rules: [{ field: 'stateCode', operator: 'in', value: ['KA', 'MH'] }],
      quotas: [],
    },
    assets: [],
    rightsDeclared: false,
    disclosureConfirmed: true,
    activity: [
      {
        id: crypto.randomUUID(),
        timestampLabel: 'Just now',
        actor: snapshot.session.name,
        message: 'Pre-order batch draft created.',
        highlight: true,
      },
    ],
    updatedAt: now,
  };

  const next: WorkspaceSnapshot = {
    ...snapshot,
    campaigns: [campaign, ...snapshot.campaigns],
    projects: snapshot.projects.map((p) =>
      p.id === projectId ? { ...p, campaignCount: p.campaignCount + 1, updatedAt: now } : p,
    ),
  };
  saveDemoSnapshot(next);
  return { snapshot: next, campaign };
}

export function transitionDemoCampaignStatus(
  snapshot: WorkspaceSnapshot,
  campaignId: string,
  nextStatus: CampaignRecord['status'],
  note: string,
): WorkspaceSnapshot {
  const target = snapshot.campaigns.find((c) => c.id === campaignId);
  if (!target) {
    throw new Error('Campaign not found');
  }
  assertCampaignTransition(target.status, nextStatus);
  const now = new Date().toISOString();
  const next: WorkspaceSnapshot = {
    ...snapshot,
    campaigns: snapshot.campaigns.map((c) =>
      c.id === campaignId
        ? {
            ...c,
            status: nextStatus,
            updatedAt: now,
            activity: [
              {
                id: crypto.randomUUID(),
                timestampLabel: 'Just now',
                actor: snapshot.session.name,
                message: note,
                highlight: true,
              },
              ...c.activity,
            ],
          }
        : c,
    ),
  };
  saveDemoSnapshot(next);
  return next;
}

export function computeCampaignEstimateInr(campaign: Pick<CampaignRecord, 'recruitmentSource' | 'targetCompletes'>) {
  const isByoa = campaign.recruitmentSource === 'BYOA';
  const serviceFeeMinor = isByoa ? 49900 : 350000;
  const incentiveMinor = isByoa ? 0 : campaign.targetCompletes * 4000;
  const panelRecruitmentMinor = isByoa ? 0 : campaign.targetCompletes * 2000;
  const subtotalMinor = serviceFeeMinor + incentiveMinor + panelRecruitmentMinor;
  const gstMinor = Math.round(subtotalMinor * 0.18);
  const totalMinor = subtotalMinor + gstMinor;
  return {
    serviceFeeMinor,
    incentiveMinor,
    panelRecruitmentMinor,
    subtotalMinor,
    gstMinor,
    totalMinor,
    requiredCredits: isByoa ? 1 : campaign.targetCompletes,
  };
}

export function setDemoActiveRole(snapshot: WorkspaceSnapshot, role: OrganisationRole): WorkspaceSnapshot {
  const next: WorkspaceSnapshot = {
    ...snapshot,
    session: {
      ...snapshot.session,
      activeRole: role,
    },
  };
  saveDemoSnapshot(next);
  return next;
}
