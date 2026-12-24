import type { ModerationCaseDto, ModerationSubjectType } from '@hunchlabs/contracts';

/** Reviewer checklists per subject (Plan 02 §12.2); a case's own checklist codes win. */
export const DEFAULT_CHECKLISTS: Partial<Record<ModerationSubjectType, ReadonlyArray<{ code: string; label: string }>>> = {
  // Same codes as the seller's verification checklist (Plan 02 §3.5), so review and seller view line up.
  SELLER_KYB: [
    { code: 'PAN_VERIFIED', label: 'PAN verified; name matches the legal name' },
    { code: 'GST_OR_ENROLMENT', label: 'GSTIN active (or enrolment ID), state matches' },
    { code: 'CIN_LLPIN_ACTIVE', label: 'CIN / LLPIN active (companies and LLPs)' },
    { code: 'ADDRESSES_COMPLETE', label: 'Registered, pickup and return addresses valid' },
    { code: 'SUPPORT_GRIEVANCE_CONTACTS', label: 'Support and grievance officer contacts' },
    { code: 'CATEGORY_LICENCES', label: 'Category licences valid (e.g. FSSAI)' },
    { code: 'PAYOUT_ACCOUNT_VERIFIED', label: 'Payout account verified; holder name matches' },
    { code: 'AGREEMENTS_ACCEPTED', label: 'Seller agreements accepted (current versions)' },
    { code: 'SANCTIONS_SCREENING', label: 'Sanctions screening clear' },
  ],
  PRODUCT: [
    { code: 'LABEL_MATCHES_LISTING', label: 'Label images match the listed fields' },
    { code: 'MANDATORY_DECLARATIONS', label: 'Mandatory declarations present' },
    { code: 'CLAIMS_SUBSTANTIATED', label: 'Claims are substantiated' },
    { code: 'NO_PROHIBITED_TERMS', label: 'No prohibited terms' },
    { code: 'IMAGES_ACCURATE', label: 'Images are accurate (renders disclosed)' },
  ],
  BATCH_TERMS: [
    { code: 'TARGET_MATH', label: 'Batch goal, MOQ and tiers add up' },
    { code: 'MOQ_EVIDENCE', label: 'MOQ evidence (quotation) supports the goal' },
    { code: 'TIMELINE_PLAUSIBLE', label: 'Production and dispatch timeline is plausible' },
    { code: 'ZONES_GST_MODE', label: 'Delivery zones fit the GST mode' },
    { code: 'TIER_CAPS', label: 'Within the seller tier caps' },
  ],
  MEDIA: [
    { code: 'NOT_MISLEADING', label: 'Not misleading' },
    { code: 'RENDER_DISCLOSED', label: 'Renders are labelled as renders' },
    { code: 'NO_PROHIBITED_CONTENT', label: 'No prohibited content' },
  ],
};

const humanise = (code: string) => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');

const labelFor = (subjectType: ModerationSubjectType, code: string) => DEFAULT_CHECKLISTS[subjectType]?.find((item) => item.code === code)?.label ?? humanise(code);

/**
 * The reviewer checklist: a decided case's own items win; then, for KYB, the seller's verification
 * checklist with its statuses as defaults; otherwise the subject's default list.
 */
export function checklistFor(
  kase: Pick<ModerationCaseDto, 'subjectType' | 'checklist'>,
  seeded?: ReadonlyArray<{ code: string; autoResult: string | null }> | null,
): Array<{ code: string; label: string; autoResult: string | null }> {
  if (kase.checklist.length > 0) return kase.checklist.map((item) => ({ code: item.code, label: labelFor(kase.subjectType, item.code), autoResult: item.result }));
  if (seeded && seeded.length > 0) return seeded.map((item) => ({ code: item.code, label: labelFor(kase.subjectType, item.code), autoResult: item.autoResult }));
  return (DEFAULT_CHECKLISTS[kase.subjectType] ?? []).map((item) => ({ ...item, autoResult: null }));
}
