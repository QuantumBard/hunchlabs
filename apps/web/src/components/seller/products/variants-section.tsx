'use client';

import { useState, type FormEvent } from 'react';
import {
  createProductVariantSchema,
  netQuantityUnitSchema,
  updateProductVariantSchema,
  type NetQuantityUnit,
  type ProductVariantDto,
} from '@hunchlabs/contracts';
import { Badge, Button, Input, Modal, Select, Money, minorToRupeeInput, parseInrToMinor } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import { issuesToErrors } from '../fields';
import { DataTable, Notice, useAction } from '../ui';

const UNIT_LABELS: Record<NetQuantityUnit, string> = { g: 'g', kg: 'kg', ml: 'ml', l: 'litre', N: 'pieces', cm: 'cm', m: 'metre', pair: 'pair', set: 'set' };

interface VariantDraft {
  sku: string;
  name: string;
  attributes: string;
  netQuantityValue: string;
  netQuantityUnit: NetQuantityUnit | '';
  mrp: string;
  shippingWeightGrams: string;
  lengthMm: string;
  widthMm: string;
  heightMm: string;
}

const EMPTY: VariantDraft = { sku: '', name: '', attributes: '', netQuantityValue: '', netQuantityUnit: '', mrp: '', shippingWeightGrams: '', lengthMm: '', widthMm: '', heightMm: '' };

function draftFrom(variant: ProductVariantDto): VariantDraft {
  return {
    sku: variant.sku,
    name: variant.name,
    attributes: Object.entries(variant.attributes)
      .map(([key, value]) => `${key}: ${value}`)
      .join('\n'),
    netQuantityValue: String(variant.netQuantityValue),
    netQuantityUnit: variant.netQuantityUnit,
    mrp: minorToRupeeInput(variant.mrpMinor),
    shippingWeightGrams: String(variant.shippingWeightGrams),
    lengthMm: String(variant.lengthMm),
    widthMm: String(variant.widthMm),
    heightMm: String(variant.heightMm),
  };
}

/** "size: M\ncolour: Charcoal" → `{ size: 'M', colour: 'Charcoal' }`. */
export function parseAttributes(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    if (key && value) result[key] = value;
  }
  return result;
}

function toNumber(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function bodyFrom(draft: VariantDraft) {
  return {
    sku: draft.sku.trim(),
    name: draft.name.trim(),
    attributes: parseAttributes(draft.attributes),
    netQuantityValue: toNumber(draft.netQuantityValue),
    netQuantityUnit: draft.netQuantityUnit || undefined,
    mrpMinor: parseInrToMinor(draft.mrp) ?? undefined,
    shippingWeightGrams: toNumber(draft.shippingWeightGrams),
    lengthMm: toNumber(draft.lengthMm),
    widthMm: toNumber(draft.widthMm),
    heightMm: toNumber(draft.heightMm),
  };
}

function VariantForm({ productId, variant, onDone }: { productId: string; variant: ProductVariantDto | null; onDone: (saved: ProductVariantDto) => void }) {
  const { api } = useSellerOrg();
  const save = useAction();
  const [draft, setDraft] = useState<VariantDraft>(variant ? draftFrom(variant) : EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof VariantDraft) => (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const body = bodyFrom(draft);
    const parsed = variant ? updateProductVariantSchema.safeParse(body) : createProductVariantSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() =>
      variant ? api.catalog.updateVariant(variant.productId, variant.id, parsed.data) : api.catalog.createVariant(productId, parsed.data as Parameters<typeof api.catalog.createVariant>[1]),
    );
    if (result.ok) onDone(result.value);
    else setErrors(apiFieldErrors(result.error));
  }

  return (
    <form className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" onSubmit={onSubmit} noValidate>
      <Input id="v-name" label="Variant name" required value={draft.name} onChange={set('name')} error={errors.name} hint="e.g. 250 g jar, or Size M" />
      <Input id="v-sku" label="SKU" required value={draft.sku} onChange={set('sku')} error={errors.sku} />
      <div className="grid grid-cols-2 gap-gutter-sm">
        <Input id="v-net" label="Net quantity" required inputMode="numeric" value={draft.netQuantityValue} onChange={set('netQuantityValue')} error={errors.netQuantityValue} />
        <Select id="v-unit" label="Unit" required value={draft.netQuantityUnit} onChange={set('netQuantityUnit')} error={errors.netQuantityUnit}>
          <option value="">Choose…</option>
          {netQuantityUnitSchema.options.map((unit) => (
            <option key={unit} value={unit}>
              {UNIT_LABELS[unit]}
            </option>
          ))}
        </Select>
      </div>
      <Input id="v-mrp" label="MRP (₹, incl. all taxes)" required inputMode="decimal" value={draft.mrp} onChange={set('mrp')} error={errors.mrpMinor} hint="As printed on the pack. Batch prices can't be above it." />
      <Input id="v-weight" label="Shipping weight (g)" required inputMode="numeric" value={draft.shippingWeightGrams} onChange={set('shippingWeightGrams')} error={errors.shippingWeightGrams} />
      <div className="grid grid-cols-3 gap-gutter-sm">
        <Input id="v-l" label="Length (mm)" required inputMode="numeric" value={draft.lengthMm} onChange={set('lengthMm')} error={errors.lengthMm} />
        <Input id="v-w" label="Width (mm)" required inputMode="numeric" value={draft.widthMm} onChange={set('widthMm')} error={errors.widthMm} />
        <Input id="v-h" label="Height (mm)" required inputMode="numeric" value={draft.heightMm} onChange={set('heightMm')} error={errors.heightMm} />
      </div>
      <div className="md:col-span-2">
        <Input id="v-attrs" label="Attributes (optional)" value={draft.attributes} onChange={set('attributes')} error={errors.attributes} hint="name: value, one per line, e.g. colour: Charcoal" />
      </div>
      <Notice error={save.error} className="md:col-span-2" />
      <div className="md:col-span-2">
        <Button type="submit" loading={save.pending}>
          {variant ? 'Save variant' : 'Add variant'}
        </Button>
      </div>
    </form>
  );
}

/** Variants (SKUs) of a product: what tiers sell. */
export function VariantsSection({ productId, variants, editable, onChanged }: { productId: string; variants: readonly ProductVariantDto[]; editable: boolean; onChanged: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const toggle = useAction();
  const [editing, setEditing] = useState<ProductVariantDto | 'new' | null>(null);

  async function setStatus(variant: ProductVariantDto, status: ProductVariantDto['status']) {
    const result = await toggle.run(() => api.catalog.updateVariant(variant.productId, variant.id, { status }));
    if (result.ok) {
      notify(status === 'DISCONTINUED' ? 'Variant discontinued.' : 'Variant reactivated.');
      onChanged();
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <DataTable
        caption="Variants"
        columns={['Variant', 'SKU', 'Net quantity', 'MRP', 'Unit price', 'Status', '']}
        empty="No variants yet. Add at least one before submitting."
        rows={variants.map((variant) => ({
          key: variant.id,
          cells: [
            variant.name,
            variant.sku,
            `${variant.netQuantityValue} ${UNIT_LABELS[variant.netQuantityUnit]}`,
            <Money key="m" minor={variant.mrpMinor} />,
            variant.unitSalePriceLabel ?? '—',
            variant.status === 'ACTIVE' ? <Badge key="s" tone="success">Active</Badge> : <Badge key="s">Discontinued</Badge>,
            editable ? (
              <span key="a" className="flex gap-gutter-xs">
                <Button size="sm" variant="ghost" onClick={() => setEditing(variant)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" loading={toggle.pending} onClick={() => void setStatus(variant, variant.status === 'ACTIVE' ? 'DISCONTINUED' : 'ACTIVE')}>
                  {variant.status === 'ACTIVE' ? 'Discontinue' : 'Reactivate'}
                </Button>
              </span>
            ) : null,
          ],
        }))}
      />
      <Notice error={toggle.error} />
      {editable ? (
        <div>
          <Button variant="secondary" onClick={() => setEditing('new')}>
            Add variant
          </Button>
        </div>
      ) : null}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add variant' : 'Edit variant'} maxWidthClass="max-w-2xl">
        {editing !== null ? (
          <VariantForm
            productId={productId}
            variant={editing === 'new' ? null : editing}
            onDone={() => {
              notify(editing === 'new' ? 'Variant added.' : 'Variant saved.');
              setEditing(null);
              onChanged();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}
