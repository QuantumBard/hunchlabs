import type {
  AudienceDefinitionV1,
  CampaignStatus,
  IncentiveStatus,
  OrganisationDto,
  OrganisationRole,
  ParticipationStatus,
  ProjectDto,
  ReportStatus,
} from '@hunchlabs/contracts';

export type QuestionBlockType =
  | 'SHORT_TEXT'
  | 'LONG_TEXT'
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'DROPDOWN'
  | 'RATING'
  | 'RANKING'
  | 'IMAGE_CHOICE'
  | 'DATE'
  | 'CONSENT'
  | 'PRICE_TEST';

export interface ExperimentQuestionBlock {
  id: string;
  key: string;
  type: QuestionBlockType;
  title: string;
  description?: string;
  required: boolean;
  randomiseOptions?: boolean;
  includeOther?: boolean;
  isScreener?: boolean;
  skipRuleSummary?: string;
  options?: Array<{ key: string; label: string; imageUrl?: string }>;
}

export interface ExperimentVersionRecord {
  id: string;
  versionLabel: string;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt?: string;
  questions: ExperimentQuestionBlock[];
}

export interface CampaignAssetRecord {
  id: string;
  fileName: string;
  sizeLabel: string;
  kind: 'IMAGE' | 'VIDEO' | 'PDF';
  previewUrl?: string;
  scanStatus: 'CLEAN' | 'FAILED' | 'SCANNING';
  errorMessage?: string;
}

export interface CampaignActivityEntry {
  id: string;
  timestampLabel: string;
  actor: string;
  message: string;
  highlight?: boolean;
}

export interface CampaignRecord {
  id: string;
  projectId: string;
  organisationId: string;
  name: string;
  objective:
    | 'PROBLEM_DISCOVERY'
    | 'CONCEPT_TEST'
    | 'PACKAGING_TEST'
    | 'FEATURE_PRIORITISATION'
    | 'PRICE_ACCEPTANCE'
    | 'MESSAGE_TEST';
  hypothesis: string;
  recruitmentSource: 'BYOA' | 'HUNCHLABS_PANEL' | 'PARTNER_PANEL' | 'MIXED';
  status: CampaignStatus;
  targetCompletes: number;
  achievedCompletes: number;
  estimatedMinutes: number;
  incentivePerCompleteMinor: number;
  reviewerNotes: string[];
  activeVersionId: string;
  versions: ExperimentVersionRecord[];
  audience: AudienceDefinitionV1;
  assets: CampaignAssetRecord[];
  rightsDeclared: boolean;
  disclosureConfirmed: boolean;
  activity: CampaignActivityEntry[];
  updatedAt: string;
}

export interface ProjectWithSummary extends ProjectDto {
  categoryLabel: string;
  ownerName: string;
  campaignCount: number;
  thumbnailUrl?: string;
  competitorContext?: string;
}

export interface TeamMemberRecord {
  id: string;
  name: string;
  email: string;
  role: OrganisationRole;
  status: 'ACTIVE' | 'INVITED';
  lastActiveLabel: string;
}

export interface CreditLedgerEntry {
  id: string;
  dateLabel: string;
  type: 'Usage' | 'Purchase' | 'Adjustment' | 'Expiry';
  amountCredits: number;
  balanceAfter: number;
  reference: string;
  status: 'Settled' | 'Closed';
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  dateLabel: string;
  subtotalMinor: number;
  gstMinor: number;
  status: 'Paid' | 'Pending' | 'Refunded';
}

export interface ReportRecord {
  id: string;
  campaignId: string;
  campaignName: string;
  versionLabel: string;
  status: ReportStatus;
  generatedAt: string;
  samplePassed: number;
  targetSample: number;
  sourceLabel: string;
  decisionFraming: 'STOP' | 'ITERATE' | 'TEST_FURTHER';
  summaryText: string;
  methodologyNote: string;
  limitations: string[];
  nextExperiment: string;
  isIllustrativeDemo: boolean;
}

export interface RespondentStudyRecord {
  id: string;
  title: string;
  sponsorName: string;
  topic: string;
  estimatedMinutes: number;
  incentiveMinor: number;
  recruitmentSource: 'BYOA' | 'HUNCHLABS_PANEL';
  eligibilitySummary: string;
  consentNoticeVersion: string;
  waitlistDisclosure: string;
  questions: ExperimentQuestionBlock[];
  status: 'ELIGIBLE' | 'COMPLETED';
}

export interface RespondentParticipationRecord {
  id: string;
  studyId: string;
  studyTitle: string;
  status: ParticipationStatus;
  incentiveStatus: IncentiveStatus;
  incentiveMinor: number;
  submittedAt?: string;
  receiptId?: string;
  consentCapturedAt?: string;
  consentWithdrawn?: boolean;
}

export interface DemoUserSession {
  authenticated: boolean;
  userId: string;
  name: string;
  emailOrPhone: string;
  activeOrganisationId: string;
  activeRole: OrganisationRole;
  activeAccountType?: 'BUYER' | 'SELLER';
  hasBuyerAccount?: boolean;
  hasSellerAccount?: boolean;
  onboardingCompleted: boolean;
  mfaEnabled: boolean;
}

export interface WorkspaceSnapshot {
  isIllustrativeDemo: boolean;
  session: DemoUserSession;
  organisations: OrganisationDto[];
  projects: ProjectWithSummary[];
  campaigns: CampaignRecord[];
  reports: ReportRecord[];
  teamMembers: TeamMemberRecord[];
  availableCredits: number;
  incentiveEscrowMinor: number;
  platformFeeMtdMinor: number;
  monthlyQuotaUsed: number;
  monthlyQuotaLimit: number;
  gstin: string;
  creditLedger: CreditLedgerEntry[];
  invoices: InvoiceRecord[];
  respondentStudies: RespondentStudyRecord[];
  respondentParticipations: RespondentParticipationRecord[];
}
