import { describe, expect, it } from 'vitest';

import { approvalRefusal, effectiveStatus, grantNeedsApproval, rejectionOutcome } from '../../../src/modules/admin-identity/domain/maker-checker';
import { isSensitiveKey, maskContact, maskEmail, maskedUserLabel, maskName, maskPhone, redactAuditMetadata } from '../../../src/modules/admin-identity/domain/masking';
import { evaluateStaffSession, sessionExpiresAtSec, sessionStartFromAmr } from '../../../src/modules/admin-identity/domain/staff-session.policy';
import { canReadTrail } from '../../../src/modules/admin-identity/services/admin-audit.service';
import { classifyUserQuery } from '../../../src/modules/admin-identity/services/admin-users.service';
import { normaliseRecoveryContact } from '../../../src/modules/admin-identity/services/recovery.service';

describe('masking', () => {
  it('masks e-mails, phones and names but keeps enough to confirm identity', () => {
    expect(maskEmail('ravi.kumar@gmail.com')).toBe('r•••@gmail.com');
    expect(maskEmail(null)).toBeNull();
    expect(maskPhone('+919876543210')).toBe('+91 ••••••3210');
    expect(maskPhone('+14155550123')).toBe('+•••••••0123');
    expect(maskName('Ravi Kumar')).toBe('R••• K.');
    expect(maskName('Asha')).toBe('A•••');
    expect(maskName('  ')).toBeNull();
    expect(maskContact('phone', '+919812345678')).toBe('+91 ••••••5678');
    expect(maskedUserLabel({ id: 'aaaaaaaa-0000-4000-8000-000000000000', name: null, emailNormalized: null, phoneE164: '+919800000001' })).toBe('+91 ••••••0001');
    expect(maskedUserLabel({ id: 'aaaaaaaa-0000-4000-8000-000000000000' })).toBe('User aaaaaaaa');
  });

  it('never leaves a raw contact in a masked value', () => {
    for (const phone of ['+919876543210', '+447700900123']) expect(maskPhone(phone)).not.toContain(phone.slice(1, -4));
    expect(maskEmail('someone.private@example.com')).not.toContain('someone');
  });

  it('redacts PII-looking metadata keys unless they are hashes, masks, ids or codes', () => {
    expect(isSensitiveKey('phone')).toBe(true);
    expect(isSensitiveKey('newPhoneE164')).toBe(true);
    expect(isSensitiveKey('user_agent')).toBe(true);
    expect(isSensitiveKey('contactMasked')).toBe(false);
    expect(isSensitiveKey('ipHash')).toBe(false);
    expect(isSensitiveKey('contactType')).toBe(false);
    expect(isSensitiveKey('description')).toBe(false);
    expect(isSensitiveKey('shipmentId')).toBe(false);

    expect(
      redactAuditMetadata({
        role: 'FINANCE',
        email: 'x@example.com',
        contactMasked: '+91 ••••••3210',
        nested: { accountNumber: '1234567890', ifscCode: 'HDFC0001234', note: 'ok' },
        fields: ['email'],
      }),
    ).toEqual({ role: 'FINANCE', email: '[redacted]', contactMasked: '+91 ••••••3210', nested: { accountNumber: '[redacted]', ifscCode: 'HDFC0001234', note: 'ok' }, fields: ['email'] });
    expect(redactAuditMetadata(null)).toEqual({});
    expect(redactAuditMetadata(['a'])).toEqual({});
  });
});

describe('maker-checker rules', () => {
  const base = { kind: 'PLATFORM_ROLE_GRANT' as const, status: 'PENDING' as const, requestedById: 'maker', targetUserId: 'target' };
  const superAdmin = { userId: 'checker', platformRoles: ['SUPER_ADMIN' as const] };

  it('only SUPER_ADMIN grants need a second approver', () => {
    expect(grantNeedsApproval('SUPER_ADMIN')).toBe(true);
    expect(grantNeedsApproval('FINANCE')).toBe(false);
    expect(grantNeedsApproval('SUPPORT')).toBe(false);
  });

  it('refuses approval by the requester or the target, and of a decided request', () => {
    expect(approvalRefusal(base, { userId: 'maker', platformRoles: ['SUPER_ADMIN'] })?.code).toBe('MAKER_CHECKER_VIOLATION');
    expect(approvalRefusal(base, { userId: 'target', platformRoles: ['SUPER_ADMIN'] })?.code).toBe('MAKER_CHECKER_VIOLATION');
    expect(approvalRefusal({ ...base, status: 'APPROVED' }, superAdmin)?.code).toBe('INVALID_STATE_TRANSITION');
    expect(approvalRefusal({ ...base, status: 'EXPIRED' }, superAdmin)?.code).toBe('INVALID_STATE_TRANSITION');
    expect(approvalRefusal(base, superAdmin)).toBeNull();
  });

  it('requires a SUPER_ADMIN to approve account recovery', () => {
    const recovery = { ...base, kind: 'ACCOUNT_RECOVERY' as const };
    expect(approvalRefusal(recovery, { userId: 'support-2', platformRoles: ['SUPPORT'] })?.code).toBe('PERMISSION_DENIED');
    expect(approvalRefusal(recovery, superAdmin)).toBeNull();
  });

  it("records the requester's own rejection as a cancellation", () => {
    expect(rejectionOutcome(base, { userId: 'maker', platformRoles: ['SUPER_ADMIN'] })).toBe('CANCELLED');
    expect(rejectionOutcome(base, superAdmin)).toBe('REJECTED');
    expect(rejectionOutcome({ ...base, status: 'REJECTED' }, superAdmin)).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  });

  it('reads a pending request past its expiry as EXPIRED', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    expect(effectiveStatus('PENDING', new Date('2026-12-24T09:59:59Z'), now)).toBe('EXPIRED');
    expect(effectiveStatus('PENDING', new Date('2026-12-24T10:00:01Z'), now)).toBe('PENDING');
    expect(effectiveStatus('APPROVED', new Date('2026-12-20T00:00:00Z'), now)).toBe('APPROVED');
  });
});

describe('staff session policy', () => {
  const now = 1_800_000_000;
  const limits = { maxAgeSec: 43_200, idleSec: 3_600 };

  it('takes the session start from the oldest amr entry', () => {
    expect(sessionStartFromAmr([{ method: 'totp', timestamp: now - 10 }, { method: 'oauth', timestamp: now - 500 }])).toBe(now - 500);
    expect(sessionStartFromAmr([])).toBeNull();
  });

  it('rejects sessions older than 12 h or idle for more than 60 min', () => {
    expect(evaluateStaffSession({ startedAtSec: now - 43_199, lastActiveAtSec: now - 60 }, now, limits)).toBe('OK');
    expect(evaluateStaffSession({ startedAtSec: now - 43_201, lastActiveAtSec: now - 60 }, now, limits)).toBe('STAFF_SESSION_MAX_AGE');
    expect(evaluateStaffSession({ startedAtSec: now - 100, lastActiveAtSec: now - 3_601 }, now, limits)).toBe('STAFF_SESSION_IDLE');
    expect(evaluateStaffSession({ startedAtSec: null, lastActiveAtSec: null }, now, limits)).toBe('OK');
    expect(sessionExpiresAtSec({ startedAtSec: now, lastActiveAtSec: null }, limits)).toBe(now + 43_200);
  });
});

describe('user search classification', () => {
  it('matches ids, e-mails and phones exactly and names by substring', () => {
    expect(classifyUserQuery(undefined).kind).toBe('none');
    expect(classifyUserQuery('00000000-0000-4000-8000-000000000001')).toEqual({ kind: 'id', where: { id: '00000000-0000-4000-8000-000000000001' } });
    expect(classifyUserQuery(' Ravi@Example.COM ')).toEqual({ kind: 'email', where: { emailNormalized: 'ravi@example.com' } });
    expect(classifyUserQuery('98765 43210')).toEqual({ kind: 'phone', where: { phoneE164: '+919876543210' } });
    expect(classifyUserQuery('ravi')).toEqual({ kind: 'name', where: { name: { contains: 'ravi', mode: 'insensitive' } } });
  });

  it('normalises recovery contacts the same way users store them', () => {
    expect(normaliseRecoveryContact('phone', '+91 98765-43210')).toBe('+919876543210');
    expect(normaliseRecoveryContact('email', ' New@Example.com ')).toBe('new@example.com');
  });
});

describe('decision trail permissions', () => {
  it('lets staff read the trail of resources they can decide, and SUPER_ADMIN everything', () => {
    expect(canReadTrail(['admin.user:read'], 'User')).toBe(true);
    expect(canReadTrail(['admin.moderation:decide'], 'Refund')).toBe(false);
    expect(canReadTrail(['admin.finance:read'], 'Payout')).toBe(true);
    expect(canReadTrail(['admin.audit:read'], 'Chargeback')).toBe(true);
    expect(canReadTrail(['admin.grievance:manage'], 'Grievance')).toBe(true);
  });
});
