import { InvalidStateTransitionError } from './errors.js';

/**
 * @deprecated Survey-era campaign machine, kept only until `apps/web` mock-service and the
 * `packages/application` campaign use case are retired (Plan 02 §10: the old Campaign, Quote
 * and Order machines are deleted). Do not use in new code.
 */
export type LegacyCampaignState =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SCHEDULED'
  | 'LIVE'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED';

/** @deprecated See {@link LegacyCampaignState}. */
export const LEGACY_CAMPAIGN_TRANSITIONS: Readonly<Record<LegacyCampaignState, readonly LegacyCampaignState[]>> = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['IN_REVIEW', 'CANCELLED'],
  IN_REVIEW: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'],
  CHANGES_REQUESTED: ['SUBMITTED', 'CANCELLED'],
  APPROVED: ['SCHEDULED', 'LIVE', 'CANCELLED'],
  REJECTED: [],
  SCHEDULED: ['LIVE', 'CANCELLED'],
  LIVE: ['PAUSED', 'COMPLETED', 'CANCELLED'],
  PAUSED: ['LIVE', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** @deprecated See {@link LegacyCampaignState}. */
export function assertLegacyCampaignTransition(from: LegacyCampaignState, to: LegacyCampaignState): void {
  if (!LEGACY_CAMPAIGN_TRANSITIONS[from].includes(to)) {
    throw new InvalidStateTransitionError('Campaign', from, to);
  }
}
