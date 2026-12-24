'use client';

import { useState } from 'react';
import { MEDIA_ROLE_LIMITS, mediaRoleSchema, type MediaRole, type ProductMediaDto, type ProductVariantDto } from '@hunchlabs/contracts';
import { Badge, Button, CheckboxField, FileDropzone, Input, Select, UploadedFileRow } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useUpload } from '@/hooks/use-upload';
import { Notice, useAction } from '../ui';

export const MEDIA_ROLE_LABELS: Record<MediaRole, string> = {
  PRIMARY: 'Main photo',
  GALLERY: 'Gallery',
  LABEL_FRONT: 'Label (front)',
  LABEL_BACK: 'Label (back)',
  NUTRITION_PANEL: 'Nutrition panel',
  SIZE_CHART: 'Size chart',
  VIDEO: 'Video (up to 60 s)',
};

const LABEL_ROLES: ReadonlySet<MediaRole> = new Set(['LABEL_FRONT', 'LABEL_BACK', 'NUTRITION_PANEL', 'SIZE_CHART']);

function MediaRow({ media, editable, onChanged }: { media: ProductMediaDto; editable: boolean; onChanged: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const action = useAction();
  const [altText, setAltText] = useState(media.altText);
  const thumb = media.derivatives?.thumb ?? media.url;

  async function save(patch: { altText?: string; isRender?: boolean }) {
    const result = await action.run(() => api.catalog.updateMedia(media.productId, media.id, patch));
    if (result.ok) onChanged();
  }

  async function remove() {
    const result = await action.run(() => api.catalog.deleteMedia(media.productId, media.id));
    if (result.ok) {
      notify('Removed.');
      onChanged();
    }
  }

  return (
    <li className="flex flex-col gap-gutter-sm rounded-sm border border-slate bg-obsidian p-gutter-sm sm:flex-row sm:items-start">
      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-sm border border-slate bg-carbon">
        {thumb && media.role !== 'VIDEO' ? (
          // Signed or CDN URL; next/image would need every storage host configured.
          <img src={thumb} alt={media.altText} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center font-label text-label-sm text-muted">{media.role === 'VIDEO' ? 'Video' : 'Processing'}</span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <Badge>{MEDIA_ROLE_LABELS[media.role]}</Badge>
          {media.moderationStatus === 'APPROVED' ? <Badge tone="success">Approved</Badge> : media.moderationStatus === 'REJECTED' ? <Badge tone="error">Rejected</Badge> : <Badge tone="warning">In review</Badge>}
          {media.isRender ? <Badge tone="primary">3D render / prototype</Badge> : null}
        </div>
        {editable ? (
          <div className="flex flex-col gap-gutter-xs">
            <Input id={`alt-${media.id}`} label="Alt text" value={altText} onChange={(e) => setAltText(e.target.value)} onBlur={() => altText.trim() !== media.altText && altText.trim().length >= 3 && void save({ altText: altText.trim() })} />
            <CheckboxField id={`render-${media.id}`} label="This is a 3D render or prototype, not a photo of the finished product" checked={media.isRender} onChange={(e) => void save({ isRender: e.target.checked })} />
          </div>
        ) : (
          <p className="font-body text-body-md text-muted">{media.altText}</p>
        )}
        <Notice error={action.error} />
      </div>
      {editable ? (
        <Button size="sm" variant="ghost" loading={action.pending} onClick={() => void remove()}>
          Remove
        </Button>
      ) : null}
    </li>
  );
}

/** Product media (Plan 02 §4.2): role-limited, alt text required, render disclosure explicit. */
export function MediaSection({
  productId,
  media,
  variants,
  requiredRoles,
  editable,
  onChanged,
}: {
  productId: string;
  media: readonly ProductMediaDto[];
  variants: readonly ProductVariantDto[];
  requiredRoles: readonly MediaRole[];
  editable: boolean;
  onChanged: () => void;
}) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const attach = useAction();
  const [role, setRole] = useState<MediaRole>('PRIMARY');
  const [altText, setAltText] = useState('');
  const [isRender, setIsRender] = useState(false);
  const [variantId, setVariantId] = useState('');
  const upload = useUpload(api.catalog, LABEL_ROLES.has(role) ? 'LABEL' : 'PRODUCT_MEDIA');
  const countByRole = (r: MediaRole) => media.filter((item) => item.role === r).length;
  const full = countByRole(role) >= MEDIA_ROLE_LIMITS[role];
  const missing = requiredRoles.filter((r) => countByRole(r) === 0);

  async function onFiles(files: File[]) {
    const room = MEDIA_ROLE_LIMITS[role] - countByRole(role);
    const assets = await upload.upload(files.slice(0, Math.max(room, 0)));
    let order = media.length;
    for (const asset of assets) {
      const result = await attach.run(() =>
        api.catalog.addMedia(productId, {
          assetId: asset.id,
          role,
          altText: altText.trim(),
          isRender,
          displayOrder: order++,
          ...(variantId ? { variantId } : {}),
        }),
      );
      if (!result.ok) return;
    }
    if (assets.length) {
      notify('Added. Media is reviewed before it goes public.');
      upload.reset();
      setAltText('');
      setIsRender(false);
      onChanged();
    }
  }

  const accept = role === 'VIDEO' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp,image/avif';

  return (
    <div className="flex flex-col gap-gutter-md">
      {missing.length ? <Notice tone="info">Still needed for this category: {missing.map((r) => MEDIA_ROLE_LABELS[r]).join(', ')}.</Notice> : null}
      <ul className="flex flex-col gap-gutter-sm">
        {media.map((item) => (
          <MediaRow key={item.id} media={item} editable={editable} onChanged={onChanged} />
        ))}
      </ul>
      {editable ? (
        <div className="flex flex-col gap-gutter-md rounded-sm border border-slate p-gutter-md">
          <h3 className="font-title text-title-md text-cloud">Add media</h3>
          <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
            <Select id="m-role" label="Type" value={role} onChange={(e) => setRole(e.target.value as MediaRole)}>
              {mediaRoleSchema.options.map((r) => (
                <option key={r} value={r}>
                  {MEDIA_ROLE_LABELS[r]} ({countByRole(r)}/{MEDIA_ROLE_LIMITS[r]})
                </option>
              ))}
            </Select>
            {variants.length > 1 ? (
              <Select id="m-variant" label="Variant (optional)" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
                <option value="">All variants</option>
                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.name}
                  </option>
                ))}
              </Select>
            ) : null}
            <div className="md:col-span-2">
              <Input id="m-alt" label="Alt text" required value={altText} maxLength={200} onChange={(e) => setAltText(e.target.value)} hint="Describe the image for people using screen readers, e.g. “250 g jar of mango pickle, front label”." />
            </div>
            <div className="md:col-span-2">
              <CheckboxField id="m-render" label="This is a 3D render or prototype, not a photo of the finished product" checked={isRender} onChange={(e) => setIsRender(e.target.checked)} />
            </div>
          </div>
          <FileDropzone
            label={full ? `${MEDIA_ROLE_LABELS[role]} is full` : `Upload ${MEDIA_ROLE_LABELS[role].toLowerCase()}`}
            hint={role === 'VIDEO' ? 'MP4 or WebM up to 50 MB.' : 'JPG, PNG, WebP or AVIF up to 10 MB.'}
            accept={accept}
            multiple={MEDIA_ROLE_LIMITS[role] > 1}
            disabled={full || altText.trim().length < 3 || upload.uploading || attach.pending}
            status={upload.uploading ? 'uploading' : 'idle'}
            onFiles={(files) => void onFiles(files)}
          />
          {altText.trim().length < 3 && !full ? <p className="font-label text-label-sm text-muted">Add alt text first.</p> : null}
          {upload.items.map((item) => (
            <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
          ))}
          <Notice error={attach.error} />
        </div>
      ) : null}
    </div>
  );
}
