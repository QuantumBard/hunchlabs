import { moderationDecisionSchema } from '@hunchlabs/contracts';
import { describe, expect, it } from 'vitest';

import { batchSubject, kybSubject, mediaSubject, productSubject, reviewResultFor, sameOriginNavigation } from '@/lib/decisions/case-subject';
import { checklistFor } from '@/lib/decisions/checklists';
import { buildDecisionBody } from '@/lib/decisions/rules';
import { moderationDecisionSpec } from '@/lib/decisions/specs';

import { ids } from './fixtures';

const at = '2026-12-24T04:30:00.000Z';
const kycCheck = { id: ids.alice, checkType: 'GSTIN', provider: 'mock', status: 'PASSED', nameMatchScore: 91, resultSummary: { gstStatus: 'Active', stateCode: 'KA' }, performedAt: at, expiresAt: null };
const document = { id: ids.bob, docType: 'PARTNERSHIP_DEED', assetId: ids.carol, status: 'PENDING', rejectionReason: null, createdAt: at };

describe('moderation case subject snapshot', () => {
  it('parses each KYB part with its contract and reports parts that drifted', () => {
    const { parts, drift } = kybSubject({
      checks: [kycCheck],
      documents: [document],
      checklist: [{ code: 'PAN_VERIFIED', status: 'PASSED', note: null }],
      licences: [{ id: ids.alice, unexpected: true }],
    });
    expect(parts.checks?.[0]?.nameMatchScore).toBe(91);
    expect(parts.documents?.[0]?.assetId).toBe(ids.carol);
    expect(parts.profile).toBeNull();
    expect(parts.licences).toBeNull();
    expect(drift).toEqual(['licences']);
  });

  it('treats missing parts as absent, not drift', () => {
    expect(kybSubject({}).drift).toEqual([]);
    expect(productSubject({}).parts.product).toBeNull();
    expect(batchSubject({ batch: { id: 'nope' } }).drift).toEqual(['batch']);
    expect(mediaSubject({ asset: null }).drift).toEqual([]);
  });

  it('maps the seller verification statuses to reviewer defaults', () => {
    expect(reviewResultFor('PASSED')).toBe('PASS');
    expect(reviewResultFor('FAILED')).toBe('FAIL');
    expect(reviewResultFor('NOT_APPLICABLE')).toBe('NOT_APPLICABLE');
    expect(reviewResultFor('PENDING')).toBeNull();
    expect(reviewResultFor('WARNING')).toBeNull();
  });
});

describe('moderation decision form per subject', () => {
  const kase = { id: ids.request, status: 'OPEN' as const, checklist: [] };

  it('KYB checklist starts from the seller verification checklist; a decided case keeps its own', () => {
    const seeded = [
      { code: 'PAN_VERIFIED', autoResult: 'PASS' },
      { code: 'SANCTIONS_SCREENING', autoResult: null },
    ];
    expect(checklistFor({ subjectType: 'SELLER_KYB', checklist: [] }, seeded)).toEqual([
      { code: 'PAN_VERIFIED', label: 'PAN verified; name matches the legal name', autoResult: 'PASS' },
      { code: 'SANCTIONS_SCREENING', label: 'Sanctions screening clear', autoResult: null },
    ]);
    expect(checklistFor({ subjectType: 'SELLER_KYB', checklist: [{ code: 'PAN_VERIFIED', result: 'FAIL' }] }, seeded)).toEqual([{ code: 'PAN_VERIFIED', label: 'PAN verified; name matches the legal name', autoResult: 'FAIL' }]);
    expect(checklistFor({ subjectType: 'SELLER_KYB', checklist: [] }).map((item) => item.code)).toContain('GST_OR_ENROLMENT');

    const spec = moderationDecisionSpec({ ...kase, subjectType: 'SELLER_KYB' }, '/kyb/x', true, seeded);
    const body = buildDecisionBody(spec, { reason: 'All documents match the GST and PAN records', choice: 'APPROVE', 'checklist.0.result': 'PASS', 'checklist.1.result': 'PASS' });
    expect(moderationDecisionSchema.parse(body).checklist).toEqual([
      { code: 'PAN_VERIFIED', result: 'PASS' },
      { code: 'SANCTIONS_SCREENING', result: 'PASS' },
    ]);
  });

  it('media is approved or rejected only (the API refuses REQUEST_CHANGES)', () => {
    expect(moderationDecisionSpec({ ...kase, subjectType: 'MEDIA' }, '/', true).choices?.map((choice) => choice.value)).toEqual(['APPROVE', 'REJECT']);
    expect(moderationDecisionSpec({ ...kase, subjectType: 'PRODUCT' }, '/', true).choices?.map((choice) => choice.value)).toEqual(['APPROVE', 'REQUEST_CHANGES', 'REJECT']);
  });
});

describe('file links', () => {
  it('mint signed URLs only for same-origin or typed navigations', () => {
    expect(sameOriginNavigation(new Headers({ 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(sameOriginNavigation(new Headers({ 'sec-fetch-site': 'none' }))).toBe(true);
    expect(sameOriginNavigation(new Headers())).toBe(true);
    expect(sameOriginNavigation(new Headers({ 'sec-fetch-site': 'cross-site' }))).toBe(false);
    expect(sameOriginNavigation(new Headers({ 'sec-fetch-site': 'same-site' }))).toBe(false);
  });
});
