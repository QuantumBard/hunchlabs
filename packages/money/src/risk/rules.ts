import type { $Enums } from '@hunchlabs/database';

/**
 * Pre-order risk rules (Plan 02 §8.2). Pure: the service gathers the facts (hashes and counts
 * only, never raw PII) and these functions decide which signals fire and whether the pre-order
 * is HELD (excluded from committed capital until a moderator reviews it).
 */
export type RiskSignalCode = $Enums.RiskSignalCode;

export const RISK_THRESHOLDS = Object.freeze({
  /** SHARED_INSTRUMENT: one instrument used by more than this many buyer accounts. */
  sharedInstrumentMaxAccounts: 2,
  /** ADDRESS_CLUSTER: more than this many buyers at one normalised address in a batch → signal. */
  addressClusterSignalAbove: 3,
  /** …and above this many → HELD. */
  addressClusterHoldAbove: 5,
  /** NEW_ACCOUNT_VELOCITY: accounts younger than this… */
  newAccountMaxAgeDays: 7,
  /** …with more than this many confirmed pre-orders in 24 h. */
  newAccountMaxPreorders24h: 3,
});

export interface PreorderRiskFacts {
  /** Distinct buyer accounts (including this one) that paid with the same instrument fingerprint. */
  instrumentAccountCount: number;
  /** The instrument was used by a member of the seller organisation. */
  instrumentUsedBySellerMember: boolean;
  /** The buyer shares a device or session fingerprint with a seller member. */
  sharesDeviceWithSellerMember: boolean;
  /** Distinct buyers (including this one) with the same normalised address in the batch. */
  addressBuyerCount: number;
  accountAgeDays: number | null;
  /** Confirmed pre-orders by this buyer in the last 24 h (including this one). */
  buyerPreorders24h: number;
}

export interface RiskSignalDraft {
  code: RiskSignalCode;
  score: number;
  holds: boolean;
  details: Record<string, string | number | boolean>;
}

export function evaluatePreorderRisk(facts: PreorderRiskFacts, thresholds = RISK_THRESHOLDS): RiskSignalDraft[] {
  const signals: RiskSignalDraft[] = [];
  if (facts.instrumentUsedBySellerMember || facts.sharesDeviceWithSellerMember) {
    signals.push({
      code: 'LINKED_TO_SELLER',
      score: 90,
      holds: true,
      details: { instrumentMatch: facts.instrumentUsedBySellerMember, deviceMatch: facts.sharesDeviceWithSellerMember },
    });
  }
  if (facts.instrumentAccountCount > thresholds.sharedInstrumentMaxAccounts) {
    signals.push({ code: 'SHARED_INSTRUMENT', score: 70, holds: true, details: { accounts: facts.instrumentAccountCount } });
  }
  if (facts.addressBuyerCount > thresholds.addressClusterSignalAbove) {
    const holds = facts.addressBuyerCount > thresholds.addressClusterHoldAbove;
    signals.push({ code: 'ADDRESS_CLUSTER', score: holds ? 70 : 40, holds, details: { buyers: facts.addressBuyerCount } });
  }
  if (
    facts.accountAgeDays !== null &&
    facts.accountAgeDays < thresholds.newAccountMaxAgeDays &&
    facts.buyerPreorders24h > thresholds.newAccountMaxPreorders24h
  ) {
    signals.push({
      code: 'NEW_ACCOUNT_VELOCITY',
      score: 60,
      holds: true,
      details: { accountAgeDays: facts.accountAgeDays, preorders24h: facts.buyerPreorders24h },
    });
  }
  return signals;
}

export const riskHolds = (signals: readonly RiskSignalDraft[]): boolean => signals.some((s) => s.holds);
