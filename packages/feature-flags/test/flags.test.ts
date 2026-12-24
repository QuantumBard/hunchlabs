import { describe, expect, it } from 'vitest';

import {
  coerceFlagValue,
  defaultFlagValue,
  FEATURE_FLAG_DEFINITIONS,
  FEATURE_FLAG_KEYS,
  FEATURE_FLAGS,
  isFeatureFlagKey,
} from '../src/index.js';

describe('feature flag registry', () => {
  it('keys match their definitions and the constants', () => {
    for (const key of FEATURE_FLAG_KEYS) {
      expect(FEATURE_FLAG_DEFINITIONS[key].key).toBe(key);
    }
    expect(Object.values(FEATURE_FLAGS).sort()).toEqual([...FEATURE_FLAG_KEYS].sort());
  });

  it('string flags default to one of their variants', () => {
    for (const key of FEATURE_FLAG_KEYS) {
      const definition = FEATURE_FLAG_DEFINITIONS[key];
      if ('variants' in definition) {
        expect(definition.variants as readonly unknown[]).toContain(definition.default);
      }
    }
  });

  it('pilot defaults are conservative (Plan 01 §15.6)', () => {
    expect(defaultFlagValue('checkout_mode')).toBe('hold');
    expect(defaultFlagValue('checkout_requires_phone_verification')).toBe(true);
    expect(defaultFlagValue('seller_invite_only')).toBe(true);
    expect(defaultFlagValue('whatsapp_otp_enabled')).toBe(false);
  });

  it('coerces override values by type and variant', () => {
    expect(coerceFlagValue('checkout_mode', 'reservation')).toBe('reservation');
    expect(coerceFlagValue('checkout_mode', 'yolo')).toBeNull();
    expect(coerceFlagValue('seller_invite_only', false)).toBe(false);
    expect(coerceFlagValue('seller_invite_only', 'false')).toBeNull();
    expect(isFeatureFlagKey('panel_recruitment_enabled')).toBe(false);
  });
});
