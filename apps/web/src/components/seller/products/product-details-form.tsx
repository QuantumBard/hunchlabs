'use client';

import { useState, type FormEvent } from 'react';
import { GST_RATE_BPS, updateProductSchema, type ProductDetailDto } from '@hunchlabs/contracts';
import { Button, Input, Select, Textarea, formatBpsPercent } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import { issuesToErrors } from '../fields';
import { slugify } from '../model/slug';
import { Notice, useAction } from '../ui';

function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Product identity, tax and Legal Metrology party details (Plan 02 §4.2). */
export function ProductDetailsForm({ product, editable, onSaved }: { product: ProductDetailDto; editable: boolean; onSaved: (next: ProductDetailDto) => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const save = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [title, setTitle] = useState(product.title);
  const [slug, setSlug] = useState(product.slug);
  const [brandName, setBrandName] = useState(product.brandName);
  const [shortDescription, setShortDescription] = useState(product.shortDescription);
  const [description, setDescription] = useState(product.description);
  const [story, setStory] = useState(product.story ?? '');
  const [hsnCode, setHsnCode] = useState(product.hsnCode);
  const [gstRateBps, setGstRateBps] = useState(String(product.gstRateBps));
  const [manufacturerName, setManufacturerName] = useState(product.manufacturerName);
  const [manufacturerAddress, setManufacturerAddress] = useState(product.manufacturerAddress);
  const [packerName, setPackerName] = useState(product.packerName ?? '');
  const [packerAddress, setPackerAddress] = useState(product.packerAddress ?? '');
  const [claims, setClaims] = useState(product.claims.map((claim) => claim.text).join('\n'));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const claimTexts = claims
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const existing = new Map(product.claims.map((claim) => [claim.text, claim]));
    const body = {
      title: title.trim(),
      slug,
      brandName: brandName.trim(),
      shortDescription: shortDescription.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(optional(story) !== undefined ? { story: story.trim() } : {}),
      hsnCode: hsnCode.trim(),
      gstRateBps: Number(gstRateBps),
      ...(manufacturerName.trim() ? { manufacturerName: manufacturerName.trim() } : {}),
      ...(manufacturerAddress.trim() ? { manufacturerAddress: manufacturerAddress.trim() } : {}),
      ...(optional(packerName) !== undefined ? { packerName: packerName.trim() } : {}),
      ...(optional(packerAddress) !== undefined ? { packerAddress: packerAddress.trim() } : {}),
      claims: claimTexts.map((text) => existing.get(text) ?? { text }),
    };
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => api.catalog.updateProduct(product.id, parsed.data));
    if (result.ok) {
      notify(product.status === 'APPROVED' ? 'Saved. The changes need review before your next batch uses them.' : 'Product saved.');
      onSaved(result.value);
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <form className="flex flex-col gap-gutter-lg" onSubmit={onSubmit} noValidate>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <Input id="p-title" label="Product name" required value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} error={errors.title} />
        <Input id="p-slug" label="Page address" required value={slug} onChange={(e) => setSlug(slugify(e.target.value))} error={errors.slug} hint={`/brands/…/${slug || 'your-product'}`} />
        <Input id="p-brand" label="Brand name" required value={brandName} maxLength={80} onChange={(e) => setBrandName(e.target.value)} error={errors.brandName} />
        <Input id="p-short" label="One-line description" required value={shortDescription} maxLength={160} onChange={(e) => setShortDescription(e.target.value)} error={errors.shortDescription} hint={`${shortDescription.length}/160`} />
        <div className="md:col-span-2">
          <Textarea id="p-description" label="Description" required rows={6} value={description} maxLength={10000} onChange={(e) => setDescription(e.target.value)} error={errors.description} hint="Plain text. Describe what buyers get, how it is made and how to use it." />
        </div>
        <div className="md:col-span-2">
          <Textarea id="p-story" label="Your story (optional)" rows={4} value={story} maxLength={5000} onChange={(e) => setStory(e.target.value)} error={errors.story} hint="Why you make this. Shown on the batch page under the product." />
        </div>
        <div className="md:col-span-2">
          <Textarea
            id="p-claims"
            label="Claims (optional)"
            rows={3}
            value={claims}
            onChange={(e) => setClaims(e.target.value)}
            error={errors.claims ?? Object.entries(errors).find(([key]) => key.startsWith('claims.'))?.[1]}
            hint="One per line, up to 10, e.g. “No added sugar”. Reviewers may ask for proof of any claim."
          />
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Tax</legend>
        <Input id="p-hsn" label="HSN code" required inputMode="numeric" maxLength={8} value={hsnCode} onChange={(e) => setHsnCode(e.target.value.replace(/\D/g, ''))} error={errors.hsnCode} hint="4, 6 or 8 digits. Ask your CA if unsure." />
        <Select id="p-gst" label="GST rate" required value={gstRateBps} onChange={(e) => setGstRateBps(e.target.value)} error={errors.gstRateBps} hint="Prices you set include GST.">
          {GST_RATE_BPS.map((bps) => (
            <option key={bps} value={bps}>
              {formatBpsPercent(bps)}
            </option>
          ))}
        </Select>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Manufacturer and packer</legend>
        <Input id="p-mfr" label="Manufacturer name" required value={manufacturerName} onChange={(e) => setManufacturerName(e.target.value)} error={errors.manufacturerName} />
        <Input id="p-mfr-addr" label="Manufacturer address" required value={manufacturerAddress} onChange={(e) => setManufacturerAddress(e.target.value)} error={errors.manufacturerAddress} />
        <Input id="p-packer" label="Packer name (if different)" value={packerName} onChange={(e) => setPackerName(e.target.value)} error={errors.packerName} />
        <Input id="p-packer-addr" label="Packer address" value={packerAddress} onChange={(e) => setPackerAddress(e.target.value)} error={errors.packerAddress} />
        <p className="font-body text-body-md text-muted md:col-span-2">Country of origin: India (only Indian-made goods for now).</p>
      </fieldset>

      <Notice error={save.error} />
      {editable ? (
        <div>
          <Button type="submit" loading={save.pending}>
            Save details
          </Button>
        </div>
      ) : null}
    </form>
  );
}
