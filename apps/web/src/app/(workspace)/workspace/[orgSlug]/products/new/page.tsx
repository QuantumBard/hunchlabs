'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { GST_RATE_BPS, createProductSchema, type CategoryDto } from '@hunchlabs/contracts';
import { Button, Card, Input, Select, StatePanel, formatBpsPercent } from '@hunchlabs/ui';
import { WorkspaceShell } from '@/components/workspace-shell';
import { issuesToErrors } from '@/components/seller/fields';
import { slugify } from '@/components/seller/model/slug';
import { Notice, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';

/** `/products/new`: the minimum to start a draft; the editor collects the rest. */
export default function NewProductPage() {
  const router = useRouter();
  const { api, basePath, can, organisationName } = useSellerOrg();
  const categories = useApiQuery<CategoryDto[]>('categories', (signal) => api.catalog.categories({ signal }));
  const create = useAction();
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [brandName, setBrandName] = useState(organisationName);
  const [shortDescription, setShortDescription] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRateBps, setGstRateBps] = useState('500');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const effectiveSlug = slugEdited ? slug : slugify(title);
  const leaves = useMemo(() => (categories.data ?? []).filter((c) => c.status === 'ACTIVE' && c.preorderEnabled && c.complianceSchemaId), [categories.data]);

  if (!can('product:write')) {
    return (
      <WorkspaceShell pageTitle="New product">
        <StatePanel kind="permission" title="You can't add products" description="Ask an owner or admin for product access." />
      </WorkspaceShell>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = createProductSchema.safeParse({
      categoryId,
      title: title.trim(),
      slug: effectiveSlug,
      brandName: brandName.trim(),
      shortDescription: shortDescription.trim(),
      hsnCode: hsnCode.trim(),
      gstRateBps: Number(gstRateBps),
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await create.run(() => api.catalog.createProduct(parsed.data));
    if (result.ok) router.push(`${basePath}/products/${result.value.id}`);
    else setErrors(apiFieldErrors(result.error));
  }

  return (
    <WorkspaceShell pageTitle="New product">
      <Card className="flex max-w-2xl flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-md text-cloud">Start a product</h2>
          <p className="font-body text-body-md text-muted">Add the basics now. Variants, photos and category details come next, and nothing is public until it is reviewed.</p>
        </div>
        <form className="flex flex-col gap-gutter-md" onSubmit={onSubmit} noValidate>
          <Select id="np-category" label="Category" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} error={errors.categoryId} hint={categories.loading ? 'Loading…' : 'The category decides which details and labels are required.'}>
            <option value="">Choose…</option>
            {leaves.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Input id="np-title" label="Product name" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} />
          <Input id="np-slug" label="Page address" required value={effectiveSlug} onChange={(e) => { setSlugEdited(true); setSlug(slugify(e.target.value)); }} error={errors.slug} />
          <Input id="np-brand" label="Brand name" required maxLength={80} value={brandName} onChange={(e) => setBrandName(e.target.value)} error={errors.brandName} />
          <Input id="np-short" label="One-line description" required maxLength={160} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} error={errors.shortDescription} hint={`${shortDescription.length}/160, at least 10 characters`} />
          <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
            <Input id="np-hsn" label="HSN code" required inputMode="numeric" maxLength={8} value={hsnCode} onChange={(e) => setHsnCode(e.target.value.replace(/\D/g, ''))} error={errors.hsnCode} />
            <Select id="np-gst" label="GST rate" required value={gstRateBps} onChange={(e) => setGstRateBps(e.target.value)} error={errors.gstRateBps}>
              {GST_RATE_BPS.map((bps) => (
                <option key={bps} value={bps}>
                  {formatBpsPercent(bps)}
                </option>
              ))}
            </Select>
          </div>
          <Notice error={create.error} />
          <div className="flex gap-gutter-sm">
            <Button type="submit" loading={create.pending}>
              Create draft
            </Button>
            <Button variant="ghost" onClick={() => router.push(`${basePath}/products`)}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </WorkspaceShell>
  );
}
