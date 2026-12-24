import {
  assetSchema,
  batchDetailSchema,
  batchPreviewSchema,
  complianceLicenceSchema,
  kybDocumentSchema,
  kycCheckSchema,
  payoutAccountSchema,
  productDetailSchema,
  sellerAgreementStatusSchema,
  sellerProfileSchema,
  verificationChecklistItemSchema,
} from '@hunchlabs/contracts';

/**
 * `ModerationCaseDetailDto.subject` is a reviewer snapshot keyed by subject type (contract:
 * `admin/moderation.ts`). Each part is parsed with its own contract schema; a part that is present
 * but does not match is reported as drift instead of breaking the review screen.
 */

interface SchemaOf<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

type Subject = Readonly<Record<string, unknown>>;

export interface SubjectParts<T> {
  parts: T;
  /** Parts present in the snapshot that did not match their contract schema. */
  drift: string[];
}

function parts<T extends Record<string, unknown>>(subject: Subject, schemas: { [K in keyof T]: SchemaOf<T[K]> }): SubjectParts<{ [K in keyof T]: T[K] | null }> {
  const drift: string[] = [];
  const out = {} as { [K in keyof T]: T[K] | null };
  for (const key of Object.keys(schemas) as Array<keyof T & string>) {
    const raw = subject[key];
    if (raw === undefined || raw === null) {
      out[key] = null;
      continue;
    }
    const parsed = schemas[key].safeParse(raw);
    out[key] = parsed.success ? parsed.data : null;
    if (!parsed.success) drift.push(key);
  }
  return { parts: out, drift };
}

export function kybSubject(subject: Subject) {
  return parts(subject, {
    profile: sellerProfileSchema,
    checklist: verificationChecklistItemSchema.array(),
    checks: kycCheckSchema.array(),
    documents: kybDocumentSchema.array(),
    licences: complianceLicenceSchema.array(),
    payoutAccounts: payoutAccountSchema.array(),
    agreements: sellerAgreementStatusSchema.array(),
  });
}

export function productSubject(subject: Subject) {
  return parts(subject, { product: productDetailSchema });
}

export function batchSubject(subject: Subject) {
  return parts(subject, { batch: batchDetailSchema, product: productDetailSchema, preview: batchPreviewSchema });
}

export function mediaSubject(subject: Subject) {
  return parts(subject, { asset: assetSchema });
}

/** Seller verification checklist statuses as the reviewer's default result. */
export function reviewResultFor(status: string): 'PASS' | 'FAIL' | 'NOT_APPLICABLE' | null {
  if (status === 'PASSED') return 'PASS';
  if (status === 'FAILED') return 'FAIL';
  if (status === 'NOT_APPLICABLE') return 'NOT_APPLICABLE';
  return null;
}

/** Only same-origin (or typed/bookmarked) navigations may mint a signed file URL. */
export function sameOriginNavigation(headers: { get(name: string): string | null }): boolean {
  const site = headers.get('sec-fetch-site');
  return site === null || site === 'same-origin' || site === 'none';
}
