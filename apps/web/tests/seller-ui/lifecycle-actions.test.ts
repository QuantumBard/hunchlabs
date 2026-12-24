import type { BatchDetailDto } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { availableActions, earlyCloseScheduled } from '@/components/seller/batches/status/lifecycle-actions';

const cutoffAt = '2026-12-31T18:29:59.000Z';
const terms = { cutoffAt } as unknown as BatchDetailDto['terms'];
const live = { status: 'LIVE' as const, thresholdReachedAt: '2026-12-24T10:00:00.000Z', closeAt: cutoffAt, terms };
const can = () => true;

describe('seller lifecycle actions', () => {
  it('offers Close early once the goal is met, and hides it after it is requested', () => {
    expect(availableActions(live, can, true)).toContain('close-early');
    // Requested: the close moved 24 h out, before the published cutoff.
    const requested = { ...live, closeAt: '2026-12-25T14:24:00.000Z' };
    expect(earlyCloseScheduled(requested)).toBe(true);
    expect(availableActions(requested, can, true)).not.toContain('close-early');
    expect(availableActions(requested, can, true)).toContain('pause');
    expect(availableActions({ ...live, thresholdReachedAt: null }, can, true)).not.toContain('close-early');
    expect(earlyCloseScheduled({ closeAt: null, terms: null })).toBe(false);
  });
});
