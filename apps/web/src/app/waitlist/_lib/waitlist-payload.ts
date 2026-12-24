import {
  type Attribution,
  type JoinWaitlistInput,
  WAITLIST_CATEGORY_HINTS,
  joinWaitlistSchema,
  normaliseIndianMobile,
} from '@hunchlabs/contracts';

/**
 * Pure helpers for the waitlist form (Plan 03 §7.3). The request is validated with the same zod
 * schema the API uses, so the form never sends something the API would reject as malformed.
 */
export type WaitlistRoleChoice = 'SELLER' | 'BUYER';

export const AUDIENCE_OPTIONS = [
  { value: 'lt_1k', label: 'Under 1,000 people' },
  { value: '1k-10k', label: '1,000 – 10,000' },
  { value: '10k-50k', label: '10,000 – 50,000' },
  { value: '50k-250k', label: '50,000 – 2.5 lakh' },
  { value: 'gt_250k', label: 'More than 2.5 lakh' },
] as const;

/** "How did you hear about us?" (sent as `attribution.selfReportedSource`, a short token). */
export const SOURCE_OPTIONS = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'another_maker', label: 'Another maker' },
  { value: 'friend', label: 'A friend' },
  { value: 'search', label: 'Google or another search engine' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'event', label: 'An event or meetup' },
  { value: 'incubator', label: 'An incubator or accelerator' },
  { value: 'other', label: 'Somewhere else' },
] as const;

export type WaitlistCategoryValue = (typeof WAITLIST_CATEGORY_HINTS)[number];

export interface WaitlistFormState {
  role: WaitlistRoleChoice;
  name: string;
  brand: string;
  /** Sellers pick one; buyers may pick several. */
  categories: WaitlistCategoryValue[];
  city: string;
  instagramHandle: string;
  audienceSizeBucket: string;
  plannedMonth: string;
  email: string;
  phone: string;
  emailUpdates: boolean;
  whatsappUpdates: boolean;
  privacyAccepted: boolean;
  source: string;
  /** Honeypot (hidden from people); bots that fill it are rejected by the API. */
  website: string;
}

export const EMPTY_WAITLIST_FORM: WaitlistFormState = {
  role: 'SELLER',
  name: '',
  brand: '',
  categories: [],
  city: '',
  instagramHandle: '',
  audienceSizeBucket: '',
  plannedMonth: '',
  email: '',
  phone: '',
  emailUpdates: false,
  whatsappUpdates: false,
  privacyAccepted: false,
  source: '',
  website: '',
};

export interface WaitlistContext {
  noticeVersion: string;
  turnstileToken: string;
  anonymousId?: string | undefined;
  attribution?: Attribution | undefined;
  referrerCode?: string | undefined;
}

export type WaitlistFieldErrors = Partial<Record<keyof WaitlistFormState | 'form', string>>;

const REFERRER = /^[A-Za-z0-9]{4,32}$/;

/** The `?ref=` code from a share link, when well-formed. */
export function referrerFromParam(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && REFERRER.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

/** The next `count` months as `YYYY-MM` with "Jan 2027" labels (UTC month of `now`). */
export function plannedMonthOptions(now: Date, count = 12): Array<{ value: string; label: string }> {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const options: Array<{ value: string; label: string }> = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    const month = date.getUTCMonth();
    options.push({ value: `${date.getUTCFullYear()}-${String(month + 1).padStart(2, '0')}`, label: `${months[month]} ${date.getUTCFullYear()}` });
  }
  return options;
}

function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Checks people-facing rules first, then builds the API body. */
export function buildWaitlistPayload(
  form: WaitlistFormState,
  context: WaitlistContext,
): { ok: true; payload: JoinWaitlistInput } | { ok: false; errors: WaitlistFieldErrors } {
  const errors: WaitlistFieldErrors = {};
  const isSeller = form.role === 'SELLER';
  const email = optional(form.email)?.toLowerCase();
  const rawPhone = optional(form.phone);
  const phone = rawPhone ? normaliseIndianMobile(rawPhone) : null;

  if (rawPhone && !phone) errors.phone = 'Enter a 10-digit Indian mobile number.';
  if (!email && !rawPhone) errors.email = 'Add an email address or a WhatsApp number so we can reach you.';
  if (form.emailUpdates && !email) errors.emailUpdates = 'Add your email address to get email updates.';
  if (form.whatsappUpdates && !rawPhone) errors.whatsappUpdates = 'Add your WhatsApp number to get WhatsApp updates.';
  if (!form.privacyAccepted) errors.privacyAccepted = 'Please confirm you have read the Privacy Notice.';
  if (isSeller) {
    if (!optional(form.name)) errors.name = 'Tell us your name.';
    if (!optional(form.brand)) errors.brand = 'Tell us your brand name (a working name is fine).';
    if (form.categories.length === 0) errors.categories = 'Choose the category closest to your product.';
    if (!optional(form.city)) errors.city = 'Tell us where you make or ship from.';
  } else {
    if (form.categories.length === 0) errors.categories = 'Choose at least one category.';
    if (!form.emailUpdates && !form.whatsappUpdates) errors.emailUpdates = 'Choose at least one way to hear about new batches.';
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const consentChannels = {
    ...(form.emailUpdates ? { email: true } : {}),
    ...(form.whatsappUpdates ? { whatsapp: true } : {}),
  };
  const source = optional(form.source);
  const attribution: Attribution | undefined =
    context.attribution || source ? { ...(context.attribution ?? {}), ...(source ? { selfReportedSource: source } : {}) } : undefined;

  const candidate = {
    role: form.role,
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(optional(form.name) ? { name: optional(form.name) } : {}),
    ...(isSeller && optional(form.brand) ? { brand: optional(form.brand) } : {}),
    categoryHint: (isSeller ? form.categories.slice(0, 1) : form.categories).join(','),
    ...(optional(form.city) ? { city: optional(form.city) } : {}),
    ...(isSeller && form.audienceSizeBucket ? { audienceSizeBucket: form.audienceSizeBucket } : {}),
    ...(isSeller && form.plannedMonth ? { plannedMonth: form.plannedMonth } : {}),
    ...(isSeller && optional(form.instagramHandle) ? { instagramHandle: optional(form.instagramHandle) } : {}),
    ...(context.referrerCode ? { referrerCode: context.referrerCode } : {}),
    ...(context.anonymousId ? { anonymousId: context.anonymousId } : {}),
    ...(attribution ? { attribution } : {}),
    marketingConsent: false,
    consentChannels,
    noticeVersion: context.noticeVersion,
    turnstileToken: context.turnstileToken,
    ...(form.website ? { website: form.website } : {}),
  };

  const parsed = joinWaitlistSchema.safeParse(candidate);
  if (!parsed.success) {
    const fieldErrors: WaitlistFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? 'form');
      const key = (field === 'categoryHint' ? 'categories' : field === 'consentChannels' ? 'emailUpdates' : field) as keyof WaitlistFieldErrors;
      if (key in EMPTY_WAITLIST_FORM || key === 'form') fieldErrors[key] ??= humanIssue(field);
      else fieldErrors.form ??= 'Some details could not be sent. Please check the form and try again.';
    }
    return { ok: false, errors: fieldErrors };
  }
  return { ok: true, payload: parsed.data };
}

function humanIssue(field: string): string {
  switch (field) {
    case 'email':
      return 'Enter a valid email address.';
    case 'phone':
      return 'Enter a 10-digit Indian mobile number.';
    case 'instagramHandle':
      return 'Instagram handles use letters, numbers, "." and "_" (up to 30).';
    case 'name':
    case 'brand':
    case 'city':
      return 'This is too long. Please shorten it.';
    default:
      return 'Please check this field.';
  }
}
