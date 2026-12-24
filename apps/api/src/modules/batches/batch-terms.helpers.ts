import { createHash, randomInt } from 'node:crypto';

import type { IndianStateCode, ZoneRule } from '@hunchlabs/contracts';
import { canonicalJson, computeDispatchDeadlineAt, type BatchLimits } from '@hunchlabs/domain';

import { issue, type ValidationIssue } from '../sellers/shared/http';
import { addDays, endOfIstDay, startOfNextIstDay } from '../sellers/shared/values';

export const PUBLIC_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 8-character share code from an unambiguous alphabet (no I/O/0/1). */
export function generatePublicCode(): string {
  let code = '';
  for (let i = 0; i < 8; i += 1) code += PUBLIC_CODE_ALPHABET.charAt(randomInt(PUBLIC_CODE_ALPHABET.length));
  return code;
}

/** Return windows per policy code (days after delivery; Plan 02 §4.3, §7.6). */
export const RETURN_WINDOW_DAYS: Readonly<Record<string, number>> = {
  FOOD_DAMAGE_ONLY_48H: 2,
  APPAREL_DEFECT_7D: 7,
  APPAREL_RETURN_14D: 14,
  HOME_DAMAGE_48H: 2,
  HOME_RETURN_7D: 7,
};

export const DEFAULT_ZONE_TRANSIT_DAYS = 5;

export interface TermsDates {
  opensAt: Date;
  cutoffAt: Date;
  estProductionStartAt: Date;
  estDispatchFrom: Date;
  estDispatchBy: Date;
}

/**
 * Draft defaults (editable): opens at the next IST midnight, cutoff at 23:59:59 IST 21 days later,
 * production 3 days after cutoff, dispatch from cutoff + 20 to cutoff + 31 days.
 */
export function defaultTermsDates(now: Date): TermsDates {
  const opensAt = startOfNextIstDay(now);
  const cutoffAt = endOfIstDay(addDays(opensAt, 21));
  return {
    opensAt,
    cutoffAt,
    estProductionStartAt: addDays(cutoffAt, 3),
    estDispatchFrom: addDays(cutoffAt, 20),
    estDispatchBy: addDays(cutoffAt, 31),
  };
}

/**
 * Orderings the database CHECK constraints enforce even on DRAFT versions
 * (opens < cutoff ≤ production start; cutoff ≤ dispatch from ≤ dispatch by). Checked first so
 * an edit fails with a 422 and field paths instead of a constraint error.
 */
export function structuralDateIssues(dates: TermsDates): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!(dates.opensAt < dates.cutoffAt)) issues.push(issue('CUTOFF_BEFORE_OPEN', 'cutoffAt', 'The cutoff must be after the opening time'));
  if (dates.estProductionStartAt < dates.cutoffAt) {
    issues.push(issue('PRODUCTION_BEFORE_CUTOFF', 'estProductionStartAt', 'Production starts after the cutoff'));
  }
  if (dates.estDispatchFrom < dates.cutoffAt) issues.push(issue('DISPATCH_BEFORE_CUTOFF', 'estDispatchFrom', 'Dispatch starts after the cutoff'));
  if (dates.estDispatchBy < dates.estDispatchFrom) {
    issues.push(issue('DISPATCH_WINDOW_INVALID', 'estDispatchBy', 'estDispatchBy must be on or after estDispatchFrom'));
  }
  return issues;
}

export function dispatchDeadline(estDispatchBy: Date, limits: BatchLimits): Date {
  return computeDispatchDeadlineAt(estDispatchBy, limits);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** `sha256(canonicalJson(snapshot))` (Plan 02 §5.3, I-8). */
export function termsChecksum(snapshot: unknown): string {
  return sha256Hex(canonicalJson(snapshot));
}

// ---------------------------------------------------------------------------------------------
// Zones and PIN codes
// ---------------------------------------------------------------------------------------------

/**
 * Fallback PIN → state map (India Post sorting districts) for PINs missing from
 * `pincode_directory`. 3-digit entries refine the 2-digit circle. Approximate by design; the
 * directory is authoritative.
 */
const PIN3_STATE: Readonly<Record<string, IndianStateCode>> = {
  '160': 'CH', '194': 'LA', '246': 'UK', '247': 'UK', '248': 'UK', '249': 'UK', '262': 'UK', '263': 'UK',
  '403': 'GA', '605': 'PY', '737': 'SK', '744': 'AN', '790': 'AR', '791': 'AR', '792': 'AR', '793': 'ML',
  '794': 'ML', '795': 'MN', '796': 'MZ', '797': 'NL', '798': 'NL', '799': 'TR', '682': 'KL',
};
const PIN2_STATE: Readonly<Record<string, IndianStateCode>> = {
  '11': 'DL', '12': 'HR', '13': 'HR', '14': 'PB', '15': 'PB', '16': 'PB', '17': 'HP', '18': 'JK', '19': 'JK',
  '20': 'UP', '21': 'UP', '22': 'UP', '23': 'UP', '24': 'UP', '25': 'UP', '26': 'UP', '27': 'UP', '28': 'UP',
  '30': 'RJ', '31': 'RJ', '32': 'RJ', '33': 'RJ', '34': 'RJ', '36': 'GJ', '37': 'GJ', '38': 'GJ', '39': 'GJ',
  '40': 'MH', '41': 'MH', '42': 'MH', '43': 'MH', '44': 'MH', '45': 'MP', '46': 'MP', '47': 'MP', '48': 'MP',
  '49': 'CG', '50': 'TG', '51': 'AP', '52': 'AP', '53': 'AP', '56': 'KA', '57': 'KA', '58': 'KA', '59': 'KA',
  '60': 'TN', '61': 'TN', '62': 'TN', '63': 'TN', '64': 'TN', '67': 'KL', '68': 'KL', '69': 'KL', '70': 'WB',
  '71': 'WB', '72': 'WB', '73': 'WB', '74': 'WB', '75': 'OD', '76': 'OD', '77': 'OD', '78': 'AS', '79': 'AS',
  '80': 'BR', '81': 'JH', '82': 'JH', '83': 'JH', '84': 'BR', '85': 'BR',
};

export function fallbackStateForPin(pinOrPrefix: string): IndianStateCode | null {
  return PIN3_STATE[pinOrPrefix.slice(0, 3)] ?? PIN2_STATE[pinOrPrefix.slice(0, 2)] ?? null;
}

export interface PincodeLookup {
  /** States of directory PINs starting with each prefix (empty when none known). */
  statesForPrefix(prefix: string): Promise<string[]>;
  stateForPincode(pincode: string): Promise<string | null>;
}

/** States a zone rule covers (I-11 check); unknown PINs fall back to the circle map. */
export async function coveredStates(rule: ZoneRule, lookup: PincodeLookup): Promise<string[]> {
  const states = new Set<string>();
  if ('states' in rule) for (const state of rule.states) states.add(state);
  if ('pincodePrefixes' in rule) {
    for (const prefix of rule.pincodePrefixes) {
      const known = await lookup.statesForPrefix(prefix);
      if (known.length > 0) known.forEach((state) => states.add(state));
      else {
        const fallback = fallbackStateForPin(prefix);
        if (fallback) states.add(fallback);
      }
    }
  }
  if ('pincodes' in rule) {
    for (const pincode of rule.pincodes) {
      const state = (await lookup.stateForPincode(pincode)) ?? fallbackStateForPin(pincode);
      if (state) states.add(state);
    }
  }
  return [...states];
}

/** Does the zone rule cover this PIN (whose state is `pinState`, if known)? */
export function zoneMatches(rule: ZoneRule, pincode: string, pinState: string | null): boolean {
  if ('states' in rule) return pinState !== null && (rule.states as readonly string[]).includes(pinState);
  if ('pincodePrefixes' in rule) return rule.pincodePrefixes.some((prefix) => pincode.startsWith(prefix));
  if ('pincodes' in rule) return rule.pincodes.includes(pincode);
  return false;
}

const STATE_NAMES: Readonly<Record<string, string>> = {
  AN: 'Andaman and Nicobar Islands', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam', BR: 'Bihar',
  CH: 'Chandigarh', CG: 'Chhattisgarh', DH: 'Dadra and Nagar Haveli and Daman and Diu', DL: 'Delhi', GA: 'Goa',
  GJ: 'Gujarat', HP: 'Himachal Pradesh', HR: 'Haryana', JH: 'Jharkhand', JK: 'Jammu and Kashmir', KA: 'Karnataka',
  KL: 'Kerala', LA: 'Ladakh', LD: 'Lakshadweep', MH: 'Maharashtra', ML: 'Meghalaya', MN: 'Manipur',
  MP: 'Madhya Pradesh', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha', PB: 'Punjab', PY: 'Puducherry',
  RJ: 'Rajasthan', SK: 'Sikkim', TG: 'Telangana', TN: 'Tamil Nadu', TR: 'Tripura', UK: 'Uttarakhand',
  UP: 'Uttar Pradesh', WB: 'West Bengal',
};

export const stateName = (code: string): string => STATE_NAMES[code] ?? code;

/** Human summary of a rule for buyers (full PIN lists are never exposed). */
export function coverageSummary(rule: ZoneRule): string {
  if ('states' in rule) {
    if (rule.states.length >= 30) return 'Most of India';
    const names = rule.states.map(stateName);
    return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  }
  if ('pincodePrefixes' in rule) {
    const shown = rule.pincodePrefixes.slice(0, 3).join(', ');
    return rule.pincodePrefixes.length <= 3
      ? `PIN codes starting ${shown}`
      : `PIN codes starting ${shown} and ${rule.pincodePrefixes.length - 3} more`;
  }
  return `${rule.pincodes.length} selected PIN code${rule.pincodes.length === 1 ? '' : 's'}`;
}
