import { describe, expect, it } from 'vitest';

import { buildTestActor, buildTestTenantContext, TEST_ORGANISATION_ID } from '../src/index.js';

describe('test builders', () => {
  it('builds a consented aal1 buyer by default', () => {
    const actor = buildTestActor();
    expect(actor).toMatchObject({ aal: 'aal1', mfaVerified: false, provisioned: true, needsConsent: false, platformRoles: [] });
  });

  it('derives platform permissions and tenant permissions from roles', () => {
    expect(buildTestActor({ platformRoles: ['FINANCE'] }).platformPermissions).toContain('admin.payout:approve');
    const viewer = buildTestTenantContext({ role: 'VIEWER' });
    expect(viewer.organisationId).toBe(TEST_ORGANISATION_ID);
    expect(viewer.permissions).not.toContain('product:write');
  });
});
