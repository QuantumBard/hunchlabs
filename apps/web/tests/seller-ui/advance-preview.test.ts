import { describe, expect, it } from 'vitest';

import { previewAdvance } from '@/components/seller/model/advance';

// Walkthrough batch: 30 % shares of ₹478 and ₹738 payments (delivery included), oldest first.
const availability = { shareAmountsMinor: [14_340, 22_140] };

describe('production advance preview (whole pre-order shares)', () => {
  it('releases everything when asked for all of it', () => {
    expect(previewAdvance(availability, 36_480, 50_000)).toEqual({ releaseMinor: 36_480, bestMinor: 36_480, smallestShareMinor: 14_340 });
  });

  it('takes the largest share that fits a smaller request, and says what the most is', () => {
    expect(previewAdvance(availability, 30_000, 50_000)).toEqual({ releaseMinor: 22_140, bestMinor: 36_480, smallestShareMinor: 14_340 });
  });

  it('is capped by the purchase order', () => {
    expect(previewAdvance(availability, 30_000, 30_000)).toMatchObject({ releaseMinor: 22_140, bestMinor: 22_140 });
  });

  it('releases nothing below the smallest share, or before any share is held', () => {
    expect(previewAdvance(availability, 10_000, 50_000)).toMatchObject({ releaseMinor: 0, smallestShareMinor: 14_340 });
    expect(previewAdvance({ shareAmountsMinor: [] }, 10_000, 50_000)).toEqual({ releaseMinor: 0, bestMinor: 0, smallestShareMinor: null });
  });
});
