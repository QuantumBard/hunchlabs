import { describe, expect, it } from 'vitest';

import { ErasureBlockerRegistry } from '../src/index.js';

describe('ErasureBlockerRegistry', () => {
  it('collects blockers from every registered port', async () => {
    const registry = new ErasureBlockerRegistry();
    registry.registerPreorderRetention('preorders', {
      canErase: async (userId) =>
        userId === 'busy'
          ? { allowed: false, blockers: [{ code: 'OPEN_PREORDERS', message: '2 pre-orders not delivered yet' }] }
          : { allowed: true, blockers: [] },
    });
    registry.register({ name: 'seller-obligations', blockersFor: async () => [] });

    expect(registry.names()).toEqual(['preorders', 'seller-obligations']);
    expect(await registry.blockersFor('idle')).toEqual([]);
    expect(await registry.blockersFor('busy')).toEqual([
      { code: 'OPEN_PREORDERS', message: '2 pre-orders not delivered yet', source: 'preorders' },
    ]);
  });

  it('refuses duplicate names', () => {
    const registry = new ErasureBlockerRegistry();
    registry.register({ name: 'x', blockersFor: async () => [] });
    expect(() => registry.register({ name: 'x', blockersFor: async () => [] })).toThrow(/already registered/);
  });
});
