/**
 * Batch builder model (Plan 02 §5.1–5.2, §12 batch wizard). Form values are kept as strings (what
 * the inputs hold) and converted to contract bodies on save: `PATCH /batches/:id/terms`,
 * `PUT /batches/:id/tiers`, `PUT /batches/:id/zones`. Validation reuses the contract schemas, so
 * the wizard and the API agree; a few extra checks need seller context (tier cap, MRP).
 */
import { friendlyValidationMessage } from '@/lib/validation-messages';
import {
  BATCH_LIMITS,
  MAX_ADVANCE_BPS_BY_TIER,
  replaceBatchTiersSchema,
  replaceBatchZonesSchema,
  updateBatchTermsSchema,
  type BatchTermsVersionDto,
  type IndianStateCode,
  type ReplaceBatchTiersInput,
  type ReplaceBatchZonesInput,
  type SellerTier,
  type UpdateBatchTermsInput,
  type ZoneRule,
} from '@hunchlabs/contracts';
import { minorToRupeeInput, parseInrToMinor } from '@hunchlabs/ui';
import { istDateInputValue, istEndOfDayIso, istStartOfDayIso } from '@/lib/public-data/format';

export const BATCH_WIZARD_STEPS = [
  { id: 'goal', label: 'Goal' },
  { id: 'tiers', label: 'Tiers' },
  { id: 'zones', label: 'Delivery' },
  { id: 'dates', label: 'Dates' },
  { id: 'release', label: 'Payouts' },
  { id: 'review', label: 'Review' },
] as const;
export type BatchWizardStepId = (typeof BATCH_WIZARD_STEPS)[number]['id'];

export interface TierDraft {
  key: string;
  code: string;
  label: string;
  variantId: string;
  unitsPerItem: string;
  price: string;
  maxQtyPerBuyer: string;
  maxItems: string;
}

export type ZoneRuleKind = 'states' | 'pincodePrefixes' | 'pincodes';

export interface ZoneDraft {
  key: string;
  code: string;
  label: string;
  ruleKind: ZoneRuleKind;
  /** Comma, space or newline separated values. */
  ruleValues: string;
  deliveryFee: string;
  estDaysMin: string;
  estDaysMax: string;
}

export interface FaqDraft {
  key: string;
  q: string;
  a: string;
}

export interface BatchDraft {
  goal: string;
  moqUnits: string;
  maxUnits: string;
  maxUnitsPerBuyer: string;
  /** IST calendar days (`YYYY-MM-DD`). */
  opensOn: string;
  cutoffOn: string;
  productionStartOn: string;
  dispatchFromOn: string;
  dispatchByOn: string;
  /** Percent strings, e.g. "30". */
  advancePct: string;
  holdbackPct: string;
  returnPolicyCode: string;
  tiers: TierDraft[];
  zones: ZoneDraft[];
  faq: FaqDraft[];
}

let keyCounter = 0;
export function draftKey(prefix: string): string {
  keyCounter += 1;
  return `${prefix}-${keyCounter}`;
}

export function emptyTier(variantId = ''): TierDraft {
  return { key: draftKey('tier'), code: '', label: '', variantId, unitsPerItem: '1', price: '', maxQtyPerBuyer: '5', maxItems: '' };
}

export function emptyZone(): ZoneDraft {
  return {
    key: draftKey('zone'),
    code: '',
    label: '',
    ruleKind: 'states',
    ruleValues: '',
    deliveryFee: '0',
    estDaysMin: '',
    estDaysMax: '',
  };
}

export function emptyBatchDraft(defaults: { returnPolicyCode?: string; variantId?: string } = {}): BatchDraft {
  return {
    goal: '',
    moqUnits: '',
    maxUnits: '',
    maxUnitsPerBuyer: '',
    opensOn: '',
    cutoffOn: '',
    productionStartOn: '',
    dispatchFromOn: '',
    dispatchByOn: '',
    advancePct: '0',
    holdbackPct: String(BATCH_LIMITS.defaultHoldbackBps / 100),
    returnPolicyCode: defaults.returnPolicyCode ?? '',
    tiers: [emptyTier(defaults.variantId ?? '')],
    zones: [emptyZone()],
    faq: [],
  };
}

function intOrUndefined(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : undefined;
}

/** "30" / "25.5" → bps (3000 / 2550) without floats; null when not a percentage with ≤ 2 decimals. */
export function percentToBps(value: string): number | null {
  const trimmed = value.trim().replace(/%$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole = '0', fraction = ''] = trimmed.split('.');
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0') || '0');
  return bps <= 10_000 ? bps : null;
}

export function bpsToPercentInput(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  return fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
}

export function splitList(value: string): string[] {
  return value
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function zoneRuleFromDraft(zone: Pick<ZoneDraft, 'ruleKind' | 'ruleValues'>): ZoneRule {
  const values = splitList(zone.ruleValues);
  if (zone.ruleKind === 'states') return { states: values.map((v) => v.toUpperCase()) as IndianStateCode[] };
  if (zone.ruleKind === 'pincodePrefixes') return { pincodePrefixes: values };
  return { pincodes: values };
}

function ruleToDraft(rule: ZoneRule): Pick<ZoneDraft, 'ruleKind' | 'ruleValues'> {
  if ('states' in rule) return { ruleKind: 'states', ruleValues: rule.states.join(', ') };
  if ('pincodePrefixes' in rule) return { ruleKind: 'pincodePrefixes', ruleValues: rule.pincodePrefixes.join(', ') };
  return { ruleKind: 'pincodes', ruleValues: rule.pincodes.join(', ') };
}

/** Release policy from the two editable percentages; dispatch takes the rest (Σ = 100%). */
export function releasePolicyFromDraft(draft: Pick<BatchDraft, 'advancePct' | 'holdbackPct'>) {
  const advanceBps = percentToBps(draft.advancePct) ?? 0;
  const holdbackBps = percentToBps(draft.holdbackPct) ?? 0;
  const dispatchBps = Math.max(0, 10_000 - advanceBps - holdbackBps);
  return {
    advanceBps,
    dispatchBps,
    holdbackBps,
    advanceRequiresPo: advanceBps > 0,
    buyerProtectionCapMinor: BATCH_LIMITS.defaultBuyerProtectionCapMinor,
    maxPreorderTotalMinor: advanceBps > 0 ? BATCH_LIMITS.maxPreorderTotalWithAdvanceMinor : null,
  };
}

/** Body for `PATCH /batches/:id/terms` from whatever is filled in (drafts may be partial). */
export function termsBodyFromDraft(draft: BatchDraft): UpdateBatchTermsInput {
  const body: Record<string, unknown> = {};
  const goal = parseInrToMinor(draft.goal);
  if (goal !== null && goal > 0) body.targetCapitalMinor = goal;
  const moq = intOrUndefined(draft.moqUnits);
  if (moq) body.moqUnits = moq;
  const maxUnits = intOrUndefined(draft.maxUnits);
  if (maxUnits) body.maxUnits = maxUnits;
  const perBuyer = intOrUndefined(draft.maxUnitsPerBuyer);
  if (perBuyer) body.maxUnitsPerBuyer = perBuyer;
  const opensAt = draft.opensOn ? istStartOfDayIso(draft.opensOn) : null;
  if (opensAt) body.opensAt = opensAt;
  const cutoffAt = draft.cutoffOn ? istEndOfDayIso(draft.cutoffOn) : null;
  if (cutoffAt) body.cutoffAt = cutoffAt;
  const prod = draft.productionStartOn ? istStartOfDayIso(draft.productionStartOn) : null;
  if (prod) body.estProductionStartAt = prod;
  const from = draft.dispatchFromOn ? istStartOfDayIso(draft.dispatchFromOn) : null;
  if (from) body.estDispatchFrom = from;
  const by = draft.dispatchByOn ? istEndOfDayIso(draft.dispatchByOn) : null;
  if (by) body.estDispatchBy = by;
  body.refundPolicyCode = 'PLATFORM_STANDARD_V1';
  if (draft.returnPolicyCode) body.returnPolicyCode = draft.returnPolicyCode;
  body.releasePolicy = releasePolicyFromDraft(draft);
  // The terms DTO does not return the FAQ, so an empty list here means "unchanged", never "clear".
  const faq = draft.faq.filter((item) => item.q.trim() || item.a.trim()).map((item) => ({ q: item.q.trim(), a: item.a.trim() }));
  if (faq.length > 0) body.faq = faq;
  return body as UpdateBatchTermsInput;
}

export function tiersBodyFromDraft(draft: BatchDraft): ReplaceBatchTiersInput {
  return {
    tiers: draft.tiers.map((tier) => {
      const maxItems = intOrUndefined(tier.maxItems);
      return {
        code: tier.code.trim().toUpperCase(),
        label: tier.label.trim(),
        variantId: tier.variantId,
        unitsPerItem: intOrUndefined(tier.unitsPerItem) ?? 0,
        priceMinor: parseInrToMinor(tier.price) ?? 0,
        maxQtyPerBuyer: intOrUndefined(tier.maxQtyPerBuyer) ?? 0,
        ...(maxItems ? { maxItems } : {}),
      };
    }),
  };
}

export function zonesBodyFromDraft(draft: BatchDraft): ReplaceBatchZonesInput {
  return {
    zones: draft.zones.map((zone) => {
      const min = intOrUndefined(zone.estDaysMin);
      const max = intOrUndefined(zone.estDaysMax);
      return {
        code: zone.code.trim().toUpperCase(),
        label: zone.label.trim(),
        rule: zoneRuleFromDraft(zone),
        deliveryFeeMinor: parseInrToMinor(zone.deliveryFee) ?? -1,
        ...(min ? { estDeliveryDaysMin: min } : {}),
        ...(max ? { estDeliveryDaysMax: max } : {}),
      };
    }),
  };
}

/** Rebuilds the draft from the DRAFT terms version returned by the API. */
export function draftFromTerms(terms: BatchTermsVersionDto): BatchDraft {
  return {
    goal: minorToRupeeInput(terms.targetCapitalMinor),
    moqUnits: terms.moqUnits ? String(terms.moqUnits) : '',
    maxUnits: terms.maxUnits ? String(terms.maxUnits) : '',
    maxUnitsPerBuyer: terms.maxUnitsPerBuyer ? String(terms.maxUnitsPerBuyer) : '',
    opensOn: istDateInputValue(terms.opensAt),
    cutoffOn: istDateInputValue(terms.cutoffAt),
    productionStartOn: istDateInputValue(terms.estProductionStartAt),
    dispatchFromOn: istDateInputValue(terms.estDispatchFrom),
    dispatchByOn: istDateInputValue(terms.estDispatchBy),
    advancePct: bpsToPercentInput(terms.releasePolicy.advanceBps),
    holdbackPct: bpsToPercentInput(terms.releasePolicy.holdbackBps),
    returnPolicyCode: terms.returnPolicyCode,
    tiers:
      terms.tiers.length > 0
        ? terms.tiers.map((tier) => ({
            key: draftKey('tier'),
            code: tier.code,
            label: tier.label,
            variantId: tier.variantId,
            unitsPerItem: String(tier.unitsPerItem),
            price: minorToRupeeInput(tier.priceMinor),
            maxQtyPerBuyer: String(tier.maxQtyPerBuyer),
            maxItems: tier.maxItems ? String(tier.maxItems) : '',
          }))
        : [emptyTier()],
    zones:
      terms.zones.length > 0
        ? terms.zones.map((zone) => ({
            key: draftKey('zone'),
            code: zone.code,
            label: zone.label,
            ...ruleToDraft(zone.rule),
            deliveryFee: minorToRupeeInput(zone.deliveryFeeMinor),
            estDaysMin: zone.estDeliveryDaysMin ? String(zone.estDeliveryDaysMin) : '',
            estDaysMax: zone.estDeliveryDaysMax ? String(zone.estDeliveryDaysMax) : '',
          }))
        : [emptyZone()],
    faq: [],
  };
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

export type WizardErrors = Record<string, string>;

export interface SellerContext {
  tier: SellerTier;
  /** `capabilities.maxBatchTargetMinor`. */
  maxBatchTargetMinor: number;
  /** `capabilities.maxAdvanceBps` (≤ tier ceiling). */
  maxAdvanceBps: number;
  /** variantId → MRP per unit (paise), to check tier price ≤ MRP × units in the tier. */
  variantMrpMinor: Readonly<Record<string, number>>;
  allowedReturnPolicyCodes: readonly string[];
}

interface Issue {
  path: PropertyKey[];
  message: string;
}

function collect(errors: WizardErrors, issues: readonly Issue[], prefix: string): void {
  for (const issue of issues) {
    const key = [prefix, ...issue.path.map(String)].filter(Boolean).join('.');
    if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
  }
}

/** Errors for one step, keyed by field path (`goal`, `tiers.0.price`, `zones.1.ruleValues`, …). */
export function validateStep(step: BatchWizardStepId, draft: BatchDraft, ctx: SellerContext): WizardErrors {
  const errors: WizardErrors = {};
  if (step === 'goal') {
    const goal = parseInrToMinor(draft.goal);
    if (goal === null || goal <= 0) errors.goal = 'Enter the batch goal in rupees.';
    else if (goal > ctx.maxBatchTargetMinor) errors.goal = 'This is above your current batch limit.';
    const moq = intOrUndefined(draft.moqUnits);
    const max = intOrUndefined(draft.maxUnits);
    const perBuyer = intOrUndefined(draft.maxUnitsPerBuyer);
    if (!moq) errors.moqUnits = 'Enter the minimum run (MOQ) in units.';
    if (!max) errors.maxUnits = 'Enter the most units you can make.';
    if (!perBuyer) errors.maxUnitsPerBuyer = 'Enter a per-buyer limit.';
    if (moq && max && max < moq) errors.maxUnits = 'Must be at least the MOQ.';
    if (moq && max && max > moq * BATCH_LIMITS.maxUnitsMultipleOfMoq) errors.maxUnits = 'Must be at most 3 × the MOQ.';
    if (max && perBuyer && perBuyer > max) errors.maxUnitsPerBuyer = 'Cannot exceed the maximum units.';
    const minTierPrice = Math.min(...draft.tiers.map((t) => parseInrToMinor(t.price) ?? Number.POSITIVE_INFINITY));
    if (goal && Number.isFinite(minTierPrice) && goal < minTierPrice * BATCH_LIMITS.minTargetToMinTierPriceMultiple) {
      errors.goal = 'The goal must be at least 10 × your lowest tier price.';
    }
  }
  if (step === 'tiers') {
    const parsed = replaceBatchTiersSchema.safeParse(tiersBodyFromDraft(draft));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const [, index, field] = issue.path;
        const fieldKey = field === 'priceMinor' ? 'price' : String(field ?? '');
        const key = index === undefined ? 'tiers' : `tiers.${String(index)}${fieldKey ? `.${fieldKey}` : ''}`;
        if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
      }
    }
    draft.tiers.forEach((tier, index) => {
      const price = parseInrToMinor(tier.price);
      const unitMrp = ctx.variantMrpMinor[tier.variantId];
      const units = intOrUndefined(tier.unitsPerItem) ?? 1;
      if (!tier.variantId) errors[`tiers.${index}.variantId`] = 'Choose a variant.';
      // The tier's MRP is the variant MRP × units in the tier (a 10-pack of a ₹49 pouch: ₹490).
      if (price !== null && unitMrp !== undefined && price > unitMrp * units) errors[`tiers.${index}.price`] = 'Price cannot be above the MRP.';
      if (price === null || price <= 0) errors[`tiers.${index}.price`] = 'Enter a price in rupees.';
    });
  }
  if (step === 'zones') {
    const body = zonesBodyFromDraft(draft);
    const parsed = replaceBatchZonesSchema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const [, index, field] = issue.path;
        const fieldKey = field === 'deliveryFeeMinor' ? 'deliveryFee' : field === 'rule' ? 'ruleValues' : String(field ?? '');
        const key = index === undefined ? 'zones' : `zones.${String(index)}${fieldKey ? `.${fieldKey}` : ''}`;
        if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
      }
    }
    draft.zones.forEach((zone, index) => {
      if (splitList(zone.ruleValues).length === 0) errors[`zones.${index}.ruleValues`] = 'Add at least one state or PIN code.';
      if (parseInrToMinor(zone.deliveryFee) === null) errors[`zones.${index}.deliveryFee`] = 'Enter a fee (0 for free delivery).';
    });
  }
  if (step === 'dates') {
    if (!draft.opensOn) errors.opensOn = 'Choose the opening date.';
    if (!draft.cutoffOn) errors.cutoffOn = 'Choose the cutoff date.';
    if (!draft.productionStartOn) errors.productionStartOn = 'Choose when production starts.';
    if (!draft.dispatchFromOn) errors.dispatchFromOn = 'Choose the first dispatch date.';
    if (!draft.dispatchByOn) errors.dispatchByOn = 'Choose the last dispatch date.';
    const body = termsBodyFromDraft(draft);
    const dates = {
      opensAt: body.opensAt,
      cutoffAt: body.cutoffAt,
      estProductionStartAt: body.estProductionStartAt,
      estDispatchFrom: body.estDispatchFrom,
      estDispatchBy: body.estDispatchBy,
    };
    const parsed = updateBatchTermsSchema.safeParse(Object.fromEntries(Object.entries(dates).filter(([, v]) => v !== undefined)));
    if (!parsed.success) {
      const map: Record<string, string> = {
        opensAt: 'opensOn',
        cutoffAt: 'cutoffOn',
        estProductionStartAt: 'productionStartOn',
        estDispatchFrom: 'dispatchFromOn',
        estDispatchBy: 'dispatchByOn',
      };
      for (const issue of parsed.error.issues) {
        const key = map[String(issue.path[0])] ?? 'dates';
        if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
      }
    }
  }
  if (step === 'release') {
    const advance = percentToBps(draft.advancePct);
    const holdback = percentToBps(draft.holdbackPct);
    const ceiling = Math.min(ctx.maxAdvanceBps, MAX_ADVANCE_BPS_BY_TIER[ctx.tier]);
    if (advance === null) errors.advancePct = 'Enter a percentage.';
    else if (advance > ceiling) errors.advancePct = `Your limit is ${ceiling / 100}% at goal-met.`;
    if (holdback === null) errors.holdbackPct = 'Enter a percentage.';
    if (advance !== null && holdback !== null && advance + holdback > 10_000) errors.holdbackPct = 'Advance and holdback cannot exceed 100%.';
    if (!draft.returnPolicyCode) errors.returnPolicyCode = 'Choose the return policy.';
    else if (ctx.allowedReturnPolicyCodes.length > 0 && !ctx.allowedReturnPolicyCodes.includes(draft.returnPolicyCode)) {
      errors.returnPolicyCode = 'This return policy is not allowed for the category.';
    }
    draft.faq.forEach((item, index) => {
      if (item.q.trim().length > 0 && item.q.trim().length < 3) errors[`faq.${index}.q`] = 'Questions need at least 3 characters.';
      if (item.q.trim() && !item.a.trim()) errors[`faq.${index}.a`] = 'Add an answer.';
    });
  }
  return errors;
}

/** Whole-draft validation against the contract (before submit). */
export function validateDraft(draft: BatchDraft, ctx: SellerContext): WizardErrors {
  const errors: WizardErrors = {};
  for (const step of BATCH_WIZARD_STEPS) {
    if (step.id === 'review') continue;
    Object.assign(errors, validateStep(step.id, draft, ctx));
  }
  const terms = updateBatchTermsSchema.safeParse(termsBodyFromDraft(draft));
  if (!terms.success) collect(errors, terms.error.issues, 'terms');
  return errors;
}

/** Which wizard step owns a field path (to jump to the first error). */
export function stepForField(path: string): BatchWizardStepId {
  if (path.startsWith('tiers')) return 'tiers';
  if (path.startsWith('zones')) return 'zones';
  if (/^(opensOn|cutoffOn|productionStartOn|dispatchFromOn|dispatchByOn|dates)/.test(path)) return 'dates';
  if (/^(advancePct|holdbackPct|returnPolicyCode|faq)/.test(path)) return 'release';
  if (path.startsWith('terms.')) {
    const field = path.slice('terms.'.length);
    if (/^(opensAt|cutoffAt|estProductionStartAt|estDispatchFrom|estDispatchBy)/.test(field)) return 'dates';
    if (/^(releasePolicy|returnPolicyCode|faq)/.test(field)) return 'release';
  }
  return 'goal';
}

/** Dispatch deadline shown to the seller: last dispatch day + 7-day grace (Plan 02 D-8). */
export function dispatchDeadlineFromDraft(draft: Pick<BatchDraft, 'dispatchByOn'>): string | null {
  const by = draft.dispatchByOn ? istEndOfDayIso(draft.dispatchByOn) : null;
  if (!by) return null;
  return new Date(Date.parse(by) + BATCH_LIMITS.dispatchDeadlineGraceDays * 86_400_000).toISOString();
}

const SERVER_FIELD_TO_DRAFT: Readonly<Record<string, string>> = {
  targetCapitalMinor: 'goal',
  opensAt: 'opensOn',
  cutoffAt: 'cutoffOn',
  estProductionStartAt: 'productionStartOn',
  estDispatchFrom: 'dispatchFromOn',
  estDispatchBy: 'dispatchByOn',
  'releasePolicy.advanceBps': 'advancePct',
  'releasePolicy.holdbackBps': 'holdbackPct',
  'releasePolicy.dispatchBps': 'holdbackPct',
  'releasePolicy.maxPreorderTotalMinor': 'advancePct',
  releasePolicy: 'advancePct',
  priceMinor: 'price',
  deliveryFeeMinor: 'deliveryFee',
  rule: 'ruleValues',
  estDeliveryDaysMin: 'estDaysMin',
  estDeliveryDaysMax: 'estDaysMax',
};

/**
 * API field paths (`tiers.0.priceMinor`, `targetCapitalMinor`, `releasePolicy.advanceBps`, or a
 * preview blocker's `['zones','1','rule','states']`) → the wizard's draft keys.
 */
export function draftKeyForServerPath(path: string | readonly string[]): string {
  const parts = (typeof path === 'string' ? path.split('.') : [...path]).filter(Boolean);
  const [head, index, field] = parts;
  if ((head === 'tiers' || head === 'zones') && index !== undefined && /^\d+$/.test(index)) {
    if (!field) return `${head}.${index}`;
    return `${head}.${index}.${SERVER_FIELD_TO_DRAFT[field] ?? field}`;
  }
  if (head === 'tiers' || head === 'zones') return head;
  if (head === 'faq' && index !== undefined) return parts.join('.');
  const joined = parts.slice(0, 2).join('.');
  return SERVER_FIELD_TO_DRAFT[joined] ?? (head ? (SERVER_FIELD_TO_DRAFT[head] ?? head) : 'goal');
}

/** Maps a field-error record from the API onto draft keys. */
export function mapServerFieldErrors(errors: Readonly<Record<string, string>>): WizardErrors {
  const mapped: WizardErrors = {};
  for (const [path, message] of Object.entries(errors)) {
    const key = draftKeyForServerPath(path);
    if (!(key in mapped)) mapped[key] = message;
  }
  return mapped;
}

/** True when the step has an error key (`tiers` covers `tiers.0.price`, …). */
export function stepHasErrors(step: BatchWizardStepId, errors: WizardErrors): boolean {
  return Object.keys(errors).some((key) => stepForField(key) === step && step !== 'review');
}

const STEP_TERMS_KEYS: Readonly<Partial<Record<BatchWizardStepId, readonly string[]>>> = {
  goal: ['targetCapitalMinor', 'moqUnits', 'maxUnits', 'maxUnitsPerBuyer'],
  dates: ['opensAt', 'cutoffAt', 'estProductionStartAt', 'estDispatchFrom', 'estDispatchBy'],
  release: ['releasePolicy', 'returnPolicyCode', 'refundPolicyCode', 'faq'],
};

/** Only the terms fields a step owns, so saving one step never resubmits another's half-filled fields. */
export function termsPatchForStep(step: BatchWizardStepId, draft: BatchDraft): UpdateBatchTermsInput | null {
  const keys = STEP_TERMS_KEYS[step];
  if (!keys) return null;
  const body = termsBodyFromDraft(draft) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(body).filter(([key]) => keys.includes(key))) as UpdateBatchTermsInput;
}
