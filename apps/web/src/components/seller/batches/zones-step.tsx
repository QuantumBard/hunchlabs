'use client';

import { Plus, Trash2 } from 'lucide-react';
import { BATCH_LIMITS } from '@hunchlabs/contracts';
import { Button, Input, Select, Textarea } from '@hunchlabs/ui';
import { INDIAN_STATE_OPTIONS } from '@/lib/public-data/india';
import { emptyZone, splitList, type BatchDraft, type WizardErrors, type ZoneDraft, type ZoneRuleKind } from '../model/batch-wizard';

const RULE_LABELS: Record<ZoneRuleKind, string> = {
  states: 'States',
  pincodePrefixes: 'PIN code prefixes',
  pincodes: 'Exact PIN codes',
};

/** Delivery zones (Plan 02 §5.1): where the batch ships and the delivery fee shown up front. */
export function ZonesStep({
  draft,
  update,
  errors,
  homeStateCode,
  interStateAllowed,
  disabled,
}: {
  draft: BatchDraft;
  update: (patch: Partial<BatchDraft>) => void;
  errors: WizardErrors;
  homeStateCode: string | null;
  /** False for GST-unregistered (enrolled) sellers: intra-state only. */
  interStateAllowed: boolean;
  disabled: boolean;
}) {
  const setZone = (index: number, patch: Partial<ZoneDraft>) => update({ zones: draft.zones.map((zone, i) => (i === index ? { ...zone, ...patch } : zone)) });

  return (
    <div className="flex flex-col gap-gutter-md">
      {!interStateAllowed && homeStateCode ? (
        <p className="font-body text-body-md text-muted">
          You are not GST-registered, so you can ship only within {INDIAN_STATE_OPTIONS.find((s) => s.code === homeStateCode)?.name ?? homeStateCode}.
        </p>
      ) : null}
      {errors.zones ? <p className="font-label text-label-sm text-accent-red">{errors.zones}</p> : null}
      {draft.zones.map((zone, index) => {
        const e = (field: string) => errors[`zones.${index}.${field}`];
        const selectedStates = zone.ruleKind === 'states' ? splitList(zone.ruleValues).map((v) => v.toUpperCase()) : [];
        return (
          <fieldset key={zone.key} className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-md" disabled={disabled}>
            <legend className="px-1 font-label text-label-sm text-muted">Zone {index + 1}</legend>
            <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-3">
              <Input id={`z-label-${index}`} label="Name buyers see" required value={zone.label} onChange={(ev) => setZone(index, { label: ev.target.value })} error={e('label')} hint="e.g. “South India”" />
              <Input id={`z-code-${index}`} label="Code" required value={zone.code} maxLength={24} onChange={(ev) => setZone(index, { code: ev.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} error={e('code')} />
              <Select id={`z-kind-${index}`} label="Covers" value={zone.ruleKind} onChange={(ev) => setZone(index, { ruleKind: ev.target.value as ZoneRuleKind, ruleValues: '' })}>
                {(Object.keys(RULE_LABELS) as ZoneRuleKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {RULE_LABELS[kind]}
                  </option>
                ))}
              </Select>
              <div className="md:col-span-3">
                {zone.ruleKind === 'states' ? (
                  <fieldset className="flex flex-col gap-gutter-xs">
                    <legend className="font-label text-label-sm text-cloud">States *</legend>
                    <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto rounded-sm border border-slate p-gutter-sm md:grid-cols-4">
                      {INDIAN_STATE_OPTIONS.filter((state) => interStateAllowed || state.code === homeStateCode).map((state) => (
                        <label key={state.code} className="flex items-center gap-gutter-xs font-body text-body-md text-muted">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-signal-red"
                            checked={selectedStates.includes(state.code)}
                            onChange={(ev) => {
                              const next = ev.target.checked ? [...selectedStates, state.code] : selectedStates.filter((code) => code !== state.code);
                              setZone(index, { ruleValues: next.join(', ') });
                            }}
                          />
                          {state.name}
                        </label>
                      ))}
                    </div>
                    {e('ruleValues') ? <p className="font-label text-label-sm text-accent-red">{e('ruleValues')}</p> : null}
                  </fieldset>
                ) : (
                  <Textarea
                    id={`z-values-${index}`}
                    label={RULE_LABELS[zone.ruleKind]}
                    required
                    rows={2}
                    value={zone.ruleValues}
                    onChange={(ev) => setZone(index, { ruleValues: ev.target.value })}
                    error={e('ruleValues')}
                    hint={zone.ruleKind === 'pincodePrefixes' ? '3 to 5 digits each, separated by commas, e.g. 560, 5601' : '6-digit PIN codes separated by commas'}
                  />
                )}
              </div>
              <Input id={`z-fee-${index}`} label="Delivery fee (₹)" required inputMode="decimal" value={zone.deliveryFee} onChange={(ev) => setZone(index, { deliveryFee: ev.target.value })} error={e('deliveryFee')} hint="Shown with the price on the first screen. 0 for free delivery." />
              <Input id={`z-min-${index}`} label="Delivery days (min)" inputMode="numeric" value={zone.estDaysMin} onChange={(ev) => setZone(index, { estDaysMin: ev.target.value })} error={e('estDaysMin')} />
              <Input id={`z-max-${index}`} label="Delivery days (max)" inputMode="numeric" value={zone.estDaysMax} onChange={(ev) => setZone(index, { estDaysMax: ev.target.value })} error={e('estDaysMax')} />
            </div>
            {draft.zones.length > BATCH_LIMITS.minZones ? (
              <div>
                <Button size="sm" variant="ghost" onClick={() => update({ zones: draft.zones.filter((_, i) => i !== index) })}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove zone
                </Button>
              </div>
            ) : null}
          </fieldset>
        );
      })}
      {draft.zones.length < BATCH_LIMITS.maxZones && !disabled ? (
        <div>
          <Button variant="secondary" size="sm" onClick={() => update({ zones: [...draft.zones, emptyZone()] })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add zone
          </Button>
        </div>
      ) : null}
    </div>
  );
}
