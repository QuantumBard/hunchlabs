import { describe, expect, it } from 'vitest';
import {
  bpsToPercentInput,
  draftKeyForServerPath,
  emptyBatchDraft,
  mapServerFieldErrors,
  percentToBps,
  releasePolicyFromDraft,
  stepForField,
  stepHasErrors,
  termsBodyFromDraft,
  termsPatchForStep,
  validateStep,
  zoneRuleFromDraft,
  type BatchDraft,
  type SellerContext,
} from '@/components/seller/model/batch-wizard';
import { applyConstDefaults, buildComplianceFields, getIn, humaniseKey, issuesToFieldErrors, setIn, type JsonSchema } from '@/components/seller/model/compliance-form';
import { computeGoalRange, engagedReach, suggestedMaxUnits } from '@/components/seller/model/goal-calculator';
import { normaliseHandedOverAt, parseCsv, parseShipmentsCsv, shipmentsCsvTemplate } from '@/components/seller/model/shipments-csv';

const VARIANT = '9b2f6c1d-3e4a-4b5c-8d6e-7f8091a2b3c4';

const CTX: SellerContext = {
  tier: 'NEW',
  maxBatchTargetMinor: 50_000_000,
  maxAdvanceBps: 3000,
  variantMrpMinor: { [VARIANT]: 5500 },
  allowedReturnPolicyCodes: ['FOOD_DAMAGE_ONLY_48H'],
};

function draft(patch: Partial<BatchDraft> = {}): BatchDraft {
  const base = emptyBatchDraft({ returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H', variantId: VARIANT });
  const [tier] = base.tiers;
  return {
    ...base,
    goal: '1,50,000',
    moqUnits: '2000',
    maxUnits: '6000',
    maxUnitsPerBuyer: '20',
    tiers: [{ ...tier!, code: 'single', label: 'Single pack', price: '49' }],
    ...patch,
  };
}

describe('batch wizard model', () => {
  it('converts percentages to bps without floats', () => {
    expect(percentToBps('30')).toBe(3000);
    expect(percentToBps('25.5')).toBe(2550);
    expect(percentToBps('12.34%')).toBe(1234);
    expect(percentToBps('100.01')).toBeNull();
    expect(percentToBps('1.234')).toBeNull();
    expect(bpsToPercentInput(2550)).toBe('25.5');
    expect(bpsToPercentInput(1000)).toBe('10');
  });

  it('derives the dispatch share and the advance-batch cap from two inputs', () => {
    expect(releasePolicyFromDraft({ advancePct: '30', holdbackPct: '10' })).toMatchObject({
      advanceBps: 3000,
      dispatchBps: 6000,
      holdbackBps: 1000,
      advanceRequiresPo: true,
      maxPreorderTotalMinor: 1_000_000,
    });
    expect(releasePolicyFromDraft({ advancePct: '0', holdbackPct: '10' })).toMatchObject({ dispatchBps: 9000, maxPreorderTotalMinor: null, advanceRequiresPo: false });
  });

  it('checks a tier price against MRP × units in the tier', () => {
    const tenPack = draft({ tiers: [{ ...draft().tiers[0]!, unitsPerItem: '10', price: '490' }] });
    expect(validateStep('tiers', tenPack, CTX)['tiers.0.price']).toBeUndefined();
    const aboveMrp = draft({ tiers: [{ ...draft().tiers[0]!, unitsPerItem: '10', price: '560' }] });
    expect(validateStep('tiers', aboveMrp, CTX)['tiers.0.price']).toBe('Price cannot be above the MRP.');
  });

  it('enforces goal bounds: seller cap, MOQ range and 10× the lowest tier price', () => {
    expect(validateStep('goal', draft(), CTX)).toEqual({});
    expect(validateStep('goal', draft({ goal: '6,00,000' }), CTX).goal).toBe('This is above your current batch limit.');
    expect(validateStep('goal', draft({ maxUnits: '7000' }), CTX).maxUnits).toBe('Must be at most 3 × the MOQ.');
    expect(validateStep('goal', draft({ goal: '400' }), CTX).goal).toBe('The goal must be at least 10 × your lowest tier price.');
  });

  it('caps the advance at the seller tier and requires an allowed return policy', () => {
    expect(validateStep('release', draft({ advancePct: '40' }), CTX).advancePct).toBe('Your limit is 30% at goal-met.');
    expect(validateStep('release', draft({ advancePct: '30', holdbackPct: '80' }), CTX).holdbackPct).toBe('Advance and holdback cannot exceed 100%.');
    expect(validateStep('release', draft({ returnPolicyCode: 'APPAREL_RETURN_14D' }), CTX).returnPolicyCode).toBe(
      'This return policy is not allowed for the category.',
    );
  });

  it('uses IST end of day for cutoffs and never sends an empty FAQ', () => {
    const body = termsBodyFromDraft(draft({ cutoffOn: '2027-01-15', opensOn: '2027-01-02' })) as Record<string, unknown>;
    expect(body.cutoffAt).toBe('2027-01-15T18:29:59.000Z');
    expect(body.opensAt).toBe('2027-01-01T18:30:00.000Z');
    expect(body.targetCapitalMinor).toBe(15_000_000);
    expect('faq' in body).toBe(false);
    const withFaq = termsBodyFromDraft(draft({ faq: [{ key: 'f1', q: 'Is it vegan?', a: 'Yes.' }] })) as Record<string, unknown>;
    expect(withFaq.faq).toEqual([{ q: 'Is it vegan?', a: 'Yes.' }]);
  });

  it('saves only the fields a step owns', () => {
    const patch = termsPatchForStep('goal', draft({ cutoffOn: '2027-01-15' })) as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(['maxUnits', 'maxUnitsPerBuyer', 'moqUnits', 'targetCapitalMinor']);
    expect(Object.keys(termsPatchForStep('dates', draft({ cutoffOn: '2027-01-15' })) ?? {})).toEqual(['cutoffAt']);
    expect(termsPatchForStep('tiers', draft())).toBeNull();
  });

  it('maps API field paths and preview blockers onto wizard fields and steps', () => {
    expect(draftKeyForServerPath('targetCapitalMinor')).toBe('goal');
    expect(draftKeyForServerPath('tiers.0.priceMinor')).toBe('tiers.0.price');
    expect(draftKeyForServerPath(['zones', '1', 'rule', 'states'])).toBe('zones.1.ruleValues');
    expect(draftKeyForServerPath('releasePolicy.advanceBps')).toBe('advancePct');
    expect(draftKeyForServerPath(['cutoffAt'])).toBe('cutoffOn');
    const mapped = mapServerFieldErrors({ 'tiers.1.priceMinor': 'Too high', estDispatchBy: 'Too late' });
    expect(mapped).toEqual({ 'tiers.1.price': 'Too high', dispatchByOn: 'Too late' });
    expect(stepForField('dispatchByOn')).toBe('dates');
    expect(stepHasErrors('tiers', mapped)).toBe(true);
    expect(stepHasErrors('release', mapped)).toBe(false);
  });

  it('builds zone rules from free text', () => {
    expect(zoneRuleFromDraft({ ruleKind: 'states', ruleValues: 'ka, tn\nKL' })).toEqual({ states: ['KA', 'TN', 'KL'] });
    expect(zoneRuleFromDraft({ ruleKind: 'pincodePrefixes', ruleValues: '560 561;562' })).toEqual({ pincodePrefixes: ['560', '561', '562'] });
  });
});

describe('goal calculator (G20)', () => {
  const audience = { pastBuyers: 200, instagramFollowers: 10_000, interestSignups: 300, coldContacts: 1_000 };

  it('estimates reach and units with integer arithmetic', () => {
    expect(engagedReach(audience)).toBe(200 + 1_000 + 300 + 1_000);
    // 200×15% + 300×15% + 1,000×5% + 1,000×1% = 30 + 45 + 50 + 10
    expect(suggestedMaxUnits(audience)).toBe(135);
  });

  it('bounds the goal between the run cost and what the audience can fund', () => {
    const result = computeGoalRange({
      audience,
      unitPriceMinor: 49_000,
      unitCostMinor: 20_000,
      moqUnits: 100,
      tierCapMinor: 50_000_000,
      advanceBps: 3000,
      dispatchBps: 6000,
      holdbackBps: 1000,
      poAmountMinor: 1_500_000,
    });
    expect(result.lowerBoundMinor).toBe(2_000_000);
    expect(result.upperBoundMinor).toBe(135 * 49_000);
    expect(result.fits).toBe(true);
    expect(result.unitsAtLowerBound).toBe(41);
    expect(result.interestTarget).toBe(62);
    // Advance at the lower bound is 30% = ₹6,000, under the PO; holdback ₹2,000; dispatch the rest.
    expect(result.tranches).toEqual({ atGoalMinor: 2_000_000, advanceMinor: 600_000, dispatchMinor: 1_200_000, holdbackMinor: 200_000 });
    expect(result.cashGapMinor).toBe(1_400_000);
  });

  it('flags a run that is above the seller cap or the audience', () => {
    const result = computeGoalRange({
      audience: { pastBuyers: 0, instagramFollowers: 0, interestSignups: 0 },
      unitPriceMinor: 49_000,
      unitCostMinor: 20_000,
      moqUnits: 1_000,
      tierCapMinor: 10_000_000,
      advanceBps: 0,
      dispatchBps: 9000,
      holdbackBps: 1000,
    });
    expect(result.fits).toBe(false);
    expect(result.aboveCap).toBe(true);
    expect(result.cashGapMinor).toBe(result.productionCostMinor);
  });
});

describe('compliance form from JSON Schema', () => {
  const schema: JsonSchema = {
    type: 'object',
    required: ['fssaiLicenceNumber', 'dietaryMark', 'nutrition'],
    properties: {
      schemaVersion: { const: 1 },
      fssaiLicenceNumber: { type: 'string', pattern: '^\\d{14}$' },
      dietaryMark: { type: 'string', enum: ['VEG', 'NON_VEG'] },
      returnPolicyCode: { type: 'string', enum: ['FOOD_DAMAGE_ONLY_48H'] },
      allergens: { type: 'array', items: { type: 'string', enum: ['MILK', 'NUTS'] }, maxItems: 14 },
      nutrition: { $ref: '#/definitions/nutrition' },
      bestBeforeDays: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'null' }] },
      perServing: { type: 'object', additionalProperties: { type: 'number', minimum: 0 } },
    },
    definitions: {
      nutrition: { type: 'object', required: ['energyKcal'], properties: { energyKcal: { type: 'number', minimum: 0 }, basis: { type: 'string', enum: ['PER_100G', 'PER_100ML'] } } },
    },
  };

  it('turns the schema into typed fields', () => {
    const fields = buildComplianceFields(schema);
    const byKey = Object.fromEntries(fields.map((field) => [field.key, field]));
    expect(byKey.schemaVersion?.kind).toBe('const');
    expect(byKey.returnPolicyCode?.kind).toBe('const');
    expect(byKey.fssaiLicenceNumber).toMatchObject({ kind: 'text', label: 'FSSAI licence number', required: true, pattern: '^\\d{14}$' });
    expect(byKey.dietaryMark).toMatchObject({ kind: 'select', options: [{ value: 'VEG', label: 'Vegetarian (green mark)' }, { value: 'NON_VEG', label: 'Non-vegetarian (brown mark)' }] });
    expect(byKey.allergens).toMatchObject({ kind: 'string-list', maxItems: 14 });
    expect(byKey.bestBeforeDays).toMatchObject({ kind: 'number', integer: true, min: 1, required: false });
    expect(byKey.perServing).toMatchObject({ kind: 'map', valueKind: 'number', min: 0 });
    const nutrition = byKey.nutrition;
    expect(nutrition?.kind).toBe('group');
    if (nutrition?.kind === 'group') {
      expect(nutrition.fields.map((field) => field.path.join('.'))).toEqual(['nutrition.energyKcal', 'nutrition.basis']);
      expect(nutrition.fields[0]).toMatchObject({ kind: 'number', required: true, label: 'Energy kcal' });
    }
  });

  it('edits nested values immutably and fills constants', () => {
    const values = setIn({}, ['nutrition', 'energyKcal'], 480) as Record<string, unknown>;
    expect(getIn(values, ['nutrition', 'energyKcal'])).toBe(480);
    expect(setIn(values, ['nutrition', 'energyKcal'], undefined)).toEqual({ nutrition: {} });
    const filled = applyConstDefaults(buildComplianceFields(schema), {});
    expect(filled).toEqual({ schemaVersion: 1, returnPolicyCode: 'FOOD_DAMAGE_ONLY_48H' });
    expect(issuesToFieldErrors([{ path: ['nutrition', 'energyKcal'], message: 'Required' }, { path: [], message: 'Bad' }])).toEqual({
      // zod's default copy is rewritten for sellers; custom messages pass through.
      'nutrition.energyKcal': 'This field is required.',
      _root: 'Bad',
    });
    expect(humaniseKey('sodiumMg')).toBe('Sodium (mg)');
  });
});

describe('AWB upload CSV', () => {
  it('parses quoted fields and CRLF line endings', () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b,c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });

  it('reads IST hand-over times and rejects bad rows with line numbers', () => {
    expect(normaliseHandedOverAt('2027-03-05 14:30')).toBe('2027-03-05T09:00:00.000Z');
    expect(normaliseHandedOverAt('2027-03-05T14:30:00+05:30')).toBe('2027-03-05T09:00:00.000Z');
    expect(normaliseHandedOverAt('05/03/2027')).toBeNull();
    const csv = [
      'awb,carrier,preorderNumber,handedOverAt',
      'DTDC123456,DTDC,HL-PO-27-000123,2027-03-05 14:30',
      'SHORT,DTDC,HL-PO-27-000124,2027-03-05',
      'DTDC999999,DTDC,HL-PO-27-000123,2027-03-05',
      'DTDC555555,DTDC,HL-PO-27-000125,tomorrow',
    ].join('\n');
    const parsed = parseShipmentsCsv(csv);
    expect(parsed.rows).toEqual([{ preorderNumber: 'HL-PO-27-000123', carrier: 'DTDC', awb: 'DTDC123456', handedOverAt: '2027-03-05T09:00:00.000Z' }]);
    expect(parsed.errors.map((error) => error.line)).toEqual([3, 4, 5]);
    expect(parsed.errors[1]?.message).toBe('Duplicate of line 2.');
  });

  it('requires the header row and offers a template', () => {
    expect(parseShipmentsCsv('foo,bar\n1,2').errors[0]?.message).toMatch(/missing preorderNumber, carrier, awb, handedOverAt/);
    expect(shipmentsCsvTemplate(['HL-PO-27-000123'])).toBe('preorderNumber,carrier,awb,handedOverAt,trackingUrl\nHL-PO-27-000123,,,,\n');
  });
});
