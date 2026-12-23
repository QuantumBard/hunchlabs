export const FEATURE_FLAGS = {
  PANEL_RECRUITMENT_ENABLED: 'panel_recruitment_enabled',
  AI_QUESTION_DRAFTING_ENABLED: 'ai_question_drafting_enabled',
  MULTI_CAMPAIGN_PACKS_ENABLED: 'multi_campaign_packs_enabled',
} as const;

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS];
