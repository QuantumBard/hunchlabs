import { describe, expect, it } from 'vitest';

import {
  assignableRoles,
  canInvite,
  invitationStatus,
  maskEmail,
  removalVerdict,
  roleChangeVerdict,
} from '../../../src/modules/identity/team/team-rules';

const ME = 'actor';
const THEM = 'target';

describe('team rules (Plan 01 §5.3/§5.4)', () => {
  it('limits who may be invited or assigned', () => {
    expect(assignableRoles('OWNER')).toEqual(['ADMIN', 'MANAGER', 'OPERATIONS', 'VIEWER']);
    expect(assignableRoles('ADMIN')).toEqual(['MANAGER', 'OPERATIONS', 'VIEWER']);
    expect(assignableRoles('MANAGER')).toEqual([]);
    expect(assignableRoles('VIEWER')).toEqual([]);
    expect(canInvite('ADMIN', 'ADMIN')).toBe(false);
    expect(canInvite('OWNER', 'ADMIN')).toBe(true);
    expect(canInvite('ADMIN', 'VIEWER')).toBe(true);
    expect(canInvite('OPERATIONS', 'VIEWER')).toBe(false);
  });

  it('checks role changes against both the current and the new role', () => {
    const change = (actorRole: 'OWNER' | 'ADMIN' | 'MANAGER', targetRole: 'OWNER' | 'ADMIN' | 'MANAGER' | 'VIEWER', newRole: 'ADMIN' | 'MANAGER' | 'VIEWER', self = false) =>
      roleChangeVerdict({ actorRole, actorUserId: ME, targetUserId: self ? ME : THEM, targetRole, newRole });
    expect(change('ADMIN', 'VIEWER', 'MANAGER')).toBe('ok');
    expect(change('ADMIN', 'VIEWER', 'ADMIN')).toBe('forbidden');
    expect(change('ADMIN', 'ADMIN', 'VIEWER')).toBe('forbidden');
    expect(change('OWNER', 'ADMIN', 'VIEWER')).toBe('ok');
    expect(change('OWNER', 'OWNER', 'ADMIN')).toBe('forbidden');
    expect(change('MANAGER', 'VIEWER', 'MANAGER')).toBe('forbidden');
    expect(change('OWNER', 'VIEWER', 'VIEWER')).toBe('unchanged');
    expect(change('ADMIN', 'ADMIN', 'MANAGER', true)).toBe('self');
  });

  it('decides removals: leave, last owner, scope and step-up', () => {
    const remove = (actorRole: 'OWNER' | 'ADMIN' | 'MANAGER' | 'VIEWER', targetRole: 'OWNER' | 'ADMIN' | 'MANAGER' | 'VIEWER', self = false, activeOwnerCount = 1) =>
      removalVerdict({ actorRole, actorUserId: ME, targetUserId: self ? ME : THEM, targetRole, activeOwnerCount });
    expect(remove('VIEWER', 'VIEWER', true)).toBe('leave');
    expect(remove('ADMIN', 'ADMIN', true)).toBe('leave');
    expect(remove('OWNER', 'OWNER', true, 1)).toBe('last_owner');
    expect(remove('OWNER', 'OWNER', true, 2)).toBe('leave');
    expect(remove('ADMIN', 'VIEWER')).toBe('remove');
    expect(remove('ADMIN', 'ADMIN')).toBe('forbidden');
    expect(remove('ADMIN', 'OWNER')).toBe('forbidden');
    expect(remove('MANAGER', 'VIEWER')).toBe('forbidden');
    expect(remove('OWNER', 'ADMIN')).toBe('remove_with_step_up');
    expect(remove('OWNER', 'MANAGER')).toBe('remove');
  });

  it('derives invitation status, keeping system-closed expired invitations as EXPIRED', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const base = { acceptedAt: null, revokedAt: null, revokedById: null, expiresAt: new Date('2026-12-30T10:00:00Z') };
    expect(invitationStatus(base, now)).toBe('PENDING');
    expect(invitationStatus({ ...base, expiresAt: new Date('2026-12-24T09:59:59Z') }, now)).toBe('EXPIRED');
    expect(invitationStatus({ ...base, acceptedAt: now }, now)).toBe('ACCEPTED');
    expect(invitationStatus({ ...base, revokedAt: now, revokedById: 'admin' }, now)).toBe('REVOKED');
    expect(invitationStatus({ ...base, expiresAt: new Date('2026-12-20T00:00:00Z'), revokedAt: now }, now)).toBe('EXPIRED');
  });

  it('masks e-mail addresses', () => {
    expect(maskEmail('meera@korafoods.in')).toBe('m***@korafoods.in');
    expect(maskEmail('a@b.co')).toBe('a***@b.co');
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail('broken')).toBe('***');
  });
});
