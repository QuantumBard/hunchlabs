import { WAITLIST_CATEGORY_HINTS } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import {
  CATEGORY_FIT,
  REFERRAL_BONUS_MAX_MAKERS,
  REFERRAL_BONUS_PER_MAKER,
  monthsUntil,
  readinessPoints,
  scoreWaitlistEntry,
} from '../../../src/modules/growth/waitlist-scoring';

const joinedAt = new Date('2026-12-24T10:00:00Z');
const base = { audienceSizeBucket: '10k-50k', plannedMonth: '2027-01', categoryHint: 'packaged-food', referredCount: 0, joinedAt };

describe('waitlist scoring (Plan 03 §7.3)', () => {
  it('scores every launch category and ranks the pilot categories first', () => {
    expect(Object.keys(CATEGORY_FIT).sort()).toEqual([...WAITLIST_CATEGORY_HINTS].sort());
    const score = (categoryHint: string) => scoreWaitlistEntry({ ...base, categoryHint });
    expect(score('packaged-food')).toBeGreaterThan(score('fashion-apparel'));
    expect(score('fashion-apparel')).toBeGreaterThan(score('home-lifestyle'));
    expect(score('home-lifestyle')).toBeGreaterThan(score('personal-care'));
    expect(score('personal-care')).toBeGreaterThan(score('other'));
    expect(score('hardware')).toBe(score('other'));
  });

  it('is audience × readiness × category fit', () => {
    expect(scoreWaitlistEntry(base)).toBe(5 * 5 * 5);
    expect(scoreWaitlistEntry({ ...base, audienceSizeBucket: 'lt_1k' })).toBe(1 * 5 * 5);
    expect(scoreWaitlistEntry({ ...base, audienceSizeBucket: null, plannedMonth: null })).toBe(1 * 1 * 5);
  });

  it('measures readiness from the join date, so a stored score never drifts', () => {
    expect(monthsUntil('2027-01', joinedAt)).toBe(1);
    expect(monthsUntil('2026-11', joinedAt)).toBe(-1);
    expect(monthsUntil('bad', joinedAt)).toBeNull();
    expect([readinessPoints('2026-12', joinedAt), readinessPoints('2027-03', joinedAt), readinessPoints('2027-06', joinedAt), readinessPoints('2028-01', joinedAt)]).toEqual([5, 4, 2, 1]);
    expect(readinessPoints('2026-10', joinedAt)).toBe(3);
  });

  it('gives a capped, honest bonus for makers who joined with your code, plus small profile points', () => {
    const plain = scoreWaitlistEntry(base);
    expect(scoreWaitlistEntry({ ...base, referredCount: 1 })).toBe(plain + REFERRAL_BONUS_PER_MAKER);
    expect(scoreWaitlistEntry({ ...base, referredCount: 99 })).toBe(plain + REFERRAL_BONUS_MAX_MAKERS * REFERRAL_BONUS_PER_MAKER);
    expect(scoreWaitlistEntry({ ...base, referredCount: -2 })).toBe(plain);
    expect(scoreWaitlistEntry({ ...base, brand: 'Millet Co', instagramHandle: 'milletco' })).toBe(plain + 2);
  });
});
