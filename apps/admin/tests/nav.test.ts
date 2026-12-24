import { platformPermissionsForRoles } from '@hunchlabs/auth';
import type { PlatformRole } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { activeSection, canSee, groupNav, NAV_ITEMS, sectionPermissions, visibleNav } from '@/lib/nav';
import { visibleQueues } from '@/lib/queues';

const hrefs = (roles: PlatformRole[]) => visibleNav(platformPermissionsForRoles(roles)).map((item) => item.href);

describe('role-based navigation', () => {
  it('SUPPORT sees people work and grievances, not money approvals, staff or audit', () => {
    expect(hrefs(['SUPPORT'])).toEqual(['/', '/grievances', '/users', '/recovery']);
  });

  it('MODERATOR sees the trust & safety queues only', () => {
    expect(hrefs(['MODERATOR'])).toEqual(['/', '/moderation', '/kyb', '/listings', '/batches', '/risk', '/users', '/growth']);
  });

  it('FINANCE sees money screens and users, not moderation', () => {
    expect(hrefs(['FINANCE'])).toEqual(['/', '/refunds', '/payouts', '/reconciliation', '/chargebacks', '/users']);
  });

  it('SUPER_ADMIN sees every section, including staff and the audit log', () => {
    expect(hrefs(['SUPER_ADMIN'])).toEqual(NAV_ITEMS.map((item) => item.href));
  });

  it('combines roles and keeps catalogue order', () => {
    expect(hrefs(['SUPPORT', 'FINANCE'])).toEqual(['/', '/grievances', '/refunds', '/payouts', '/reconciliation', '/chargebacks', '/users', '/recovery']);
  });

  it('shows only the overview to a staff member without permissions', () => {
    expect(hrefs([])).toEqual(['/']);
    expect(canSee({ anyOf: [] }, [])).toBe(true);
  });

  it('section pages use the same permissions as their nav entry', () => {
    expect(sectionPermissions('/payouts')).toEqual(['admin.payout:approve', 'admin.finance:read']);
    expect(() => sectionPermissions('/nope')).toThrow(/Unknown console section/);
  });

  it('groups sections and highlights the longest match', () => {
    const items = visibleNav(platformPermissionsForRoles(['SUPER_ADMIN']));
    expect(groupNav(items).map((group) => group.group)).toEqual(['Overview', 'Trust & safety', 'Money', 'People', 'Governance']);
    expect(activeSection('/users/abc', items)).toBe('/users');
    expect(activeSection('/', items)).toBe('/');
    expect(activeSection('/usersx', items)).toBeNull();
    expect(activeSection(null, items)).toBeNull();
  });

  it('overview queue cards follow the same permissions', () => {
    expect(visibleQueues(platformPermissionsForRoles(['FINANCE'])).map((queue) => queue.queue)).toEqual(['refund-failures', 'payout-approvals', 'chargebacks']);
    expect(visibleQueues(platformPermissionsForRoles(['SUPPORT'])).map((queue) => queue.queue)).toEqual(['grievances']);
  });
});
