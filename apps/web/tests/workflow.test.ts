import { describe, expect, it } from 'vitest';
import {
  hasLegacyOrganisationPermission as hasOrganisationPermission,
  LEGACY_PERMISSIONS as PERMISSIONS,
} from '@hunchlabs/auth';
import { HUNCHLABS_COLORS, HUNCHLABS_TYPOGRAPHY } from '@hunchlabs/design-tokens';
import { formatInrMinor } from '@hunchlabs/ui';

describe('HunchLabs Design Tokens & UI Utilities', () => {
  it('exposes canonical Obsidian + Signal Red palette and Inter typography', () => {
    expect(HUNCHLABS_COLORS.obsidian).toBe('#08090B');
    expect(HUNCHLABS_COLORS.carbon).toBe('#121418');
    expect(HUNCHLABS_COLORS.signalRed).toBe('#E53935');
    expect(HUNCHLABS_TYPOGRAPHY.fontFamilySans).toContain('Inter');
  });

  it('formats INR minor units accurately', () => {
    expect(formatInrMinor(49900)).toBe('₹499');
    expect(formatInrMinor(1829000)).toBe('₹18,290');
    expect(formatInrMinor(0, { showZeroAsFree: true })).toBe('Free');
  });
});

describe('HunchLabs legacy role permissions', () => {
  it('enforces RBAC role permissions accurately', () => {
    expect(hasOrganisationPermission('OWNER', PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasOrganisationPermission('RESEARCHER', PERMISSIONS.CAMPAIGN_WRITE)).toBe(true);
    expect(hasOrganisationPermission('RESEARCHER', PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasOrganisationPermission('ANALYST', PERMISSIONS.REPORT_EXPORT)).toBe(true);
    expect(hasOrganisationPermission('ANALYST', PERMISSIONS.CAMPAIGN_WRITE)).toBe(false);
    expect(hasOrganisationPermission('VIEWER', PERMISSIONS.REPORT_EXPORT)).toBe(false);
  });
});
