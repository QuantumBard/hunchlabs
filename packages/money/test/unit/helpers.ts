import { commercePolicyEnvSchema } from '@hunchlabs/config';

import { type MoneyConfig, moneyConfigFromEnv } from '../../src/index.js';

/** Env defaults (Plan 02 values) with the mock provider and its local secrets. */
export function testConfig(overrides: Partial<MoneyConfig> = {}): MoneyConfig {
  const policy = commercePolicyEnvSchema.parse({});
  return { ...moneyConfigFromEnv({ ...policy, PAYMENT_PROVIDER: 'mock' }, { hosted: false }), ...overrides };
}

export const MOCK_SECRETS = { keyId: 'mock_key_id', keySecret: 'mock-key-secret-for-local-dev-only', webhookSecret: 'mock-webhook-secret-for-local-dev-only' };
