'use client';

import { Plus, Trash2 } from 'lucide-react';
import { BATCH_LIMITS, type ProductVariantDto } from '@hunchlabs/contracts';
import { Button, Input, Money, Select, parseInrToMinor } from '@hunchlabs/ui';
import { emptyTier, type BatchDraft, type TierDraft, type WizardErrors } from '../model/batch-wizard';

/** Tiers: what buyers choose (a variant × pack size at a price ≤ MRP). Plan 02 §5.1. */
export function TiersStep({
  draft,
  update,
  errors,
  variants,
  disabled,
}: {
  draft: BatchDraft;
  update: (patch: Partial<BatchDraft>) => void;
  errors: WizardErrors;
  variants: readonly ProductVariantDto[];
  disabled: boolean;
}) {
  const active = variants.filter((variant) => variant.status === 'ACTIVE');
  const setTier = (index: number, patch: Partial<TierDraft>) => update({ tiers: draft.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)) });

  return (
    <div className="flex flex-col gap-gutter-md">
      {errors.tiers ? <p className="font-label text-label-sm text-accent-red">{errors.tiers}</p> : null}
      {draft.tiers.map((tier, index) => {
        const variant = active.find((v) => v.id === tier.variantId);
        const price = parseInrToMinor(tier.price);
        const units = Number(tier.unitsPerItem) || 0;
        const e = (field: string) => errors[`tiers.${index}.${field}`];
        return (
          <fieldset key={tier.key} className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-md" disabled={disabled}>
            <legend className="px-1 font-label text-label-sm text-muted">Tier {index + 1}</legend>
            <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-3">
              <Input id={`t-label-${index}`} label="Name buyers see" required value={tier.label} onChange={(ev) => setTier(index, { label: ev.target.value })} error={e('label')} hint="e.g. “Single jar” or “Pack of 3”" />
              <Input id={`t-code-${index}`} label="Code" required value={tier.code} maxLength={24} onChange={(ev) => setTier(index, { code: ev.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} error={e('code')} hint="Short ID, e.g. SINGLE" />
              <Select id={`t-variant-${index}`} label="Variant" required value={tier.variantId} onChange={(ev) => setTier(index, { variantId: ev.target.value })} error={e('variantId')}>
                <option value="">Choose…</option>
                {active.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} (MRP {(v.mrpMinor / 100).toLocaleString('en-IN')})
                  </option>
                ))}
              </Select>
              <Input id={`t-units-${index}`} label="Units in this tier" required inputMode="numeric" value={tier.unitsPerItem} onChange={(ev) => setTier(index, { unitsPerItem: ev.target.value })} error={e('unitsPerItem')} />
              <Input
                id={`t-price-${index}`}
                label="Price (₹, incl. GST)"
                required
                inputMode="decimal"
                value={tier.price}
                onChange={(ev) => setTier(index, { price: ev.target.value })}
                error={e('price')}
                hint={variant ? `MRP for ${units || 1} unit(s): ₹${((variant.mrpMinor * Math.max(units, 1)) / 100).toLocaleString('en-IN')}` : undefined}
              />
              <Input id={`t-qty-${index}`} label="Max per buyer" required inputMode="numeric" value={tier.maxQtyPerBuyer} onChange={(ev) => setTier(index, { maxQtyPerBuyer: ev.target.value })} error={e('maxQtyPerBuyer')} />
              <Input id={`t-max-${index}`} label="Max of this tier (optional)" inputMode="numeric" value={tier.maxItems} onChange={(ev) => setTier(index, { maxItems: ev.target.value })} error={e('maxItems')} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm text-muted">
                {price && units > 0 ? (
                  <>
                    <Money minor={Math.round(price / units)} /> per unit
                  </>
                ) : null}
              </span>
              {draft.tiers.length > BATCH_LIMITS.minTiers ? (
                <Button size="sm" variant="ghost" onClick={() => update({ tiers: draft.tiers.filter((_, i) => i !== index) })}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove tier
                </Button>
              ) : null}
            </div>
          </fieldset>
        );
      })}
      {draft.tiers.length < BATCH_LIMITS.maxTiers && !disabled ? (
        <div>
          <Button variant="secondary" size="sm" onClick={() => update({ tiers: [...draft.tiers, emptyTier(active[0]?.id ?? '')] })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add tier
          </Button>
        </div>
      ) : null}
      {active.length === 0 ? <p className="font-body text-body-md text-accent-red">This product has no active variants. Add one in the product editor first.</p> : null}
    </div>
  );
}
