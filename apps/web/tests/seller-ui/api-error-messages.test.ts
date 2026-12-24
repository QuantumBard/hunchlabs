import { ApiClientError } from '@hunchlabs/api-client';
import { describe, expect, it } from 'vitest';

import { describeApiError } from '@/lib/api/errors';

const apiError = (code: string, message: string) => new ApiClientError({ status: 409, code: code as never, message });

describe('describeApiError', () => {
  it('shows the API message for CONFLICT, which says what clashed', () => {
    expect(describeApiError(apiError('CONFLICT', 'This licence number is registered to another business on HunchLabs.'))).toBe(
      'This licence number is registered to another business on HunchLabs.',
    );
  });

  it('falls back to the generic copy when a CONFLICT has no message', () => {
    expect(describeApiError(apiError('CONFLICT', ''))).toBe('This changed in the meantime. Refresh and try again.');
  });

  it('keeps product copy for codes that have it', () => {
    expect(describeApiError(apiError('SOLD_OUT', 'tier sold out'))).toBe('That option has just sold out.');
  });
});
