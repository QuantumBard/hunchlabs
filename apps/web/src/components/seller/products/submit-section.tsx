'use client';

import { useState } from 'react';
import type { CategoryComplianceSchemaResponse, ProductDetailDto } from '@hunchlabs/contracts';
import { Button, CheckboxField, Textarea } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { Notice, useAction } from '../ui';
import { productLevelAttributes, validateCompliance } from './compliance-section';
import { MEDIA_ROLE_LABELS } from './media-section';

export interface ReadinessItem {
  label: string;
  done: boolean;
}

/** What the seller still needs before submitting (mirrors the server's submit checks, Plan 02 §4.2–4.4). */
export function productReadiness(product: ProductDetailDto, schema: CategoryComplianceSchemaResponse | null): ReadinessItem[] {
  const activeVariants = product.variants.filter((variant) => variant.status === 'ACTIVE');
  const items: ReadinessItem[] = [
    { label: 'Description of at least 20 characters', done: product.description.trim().length >= 20 },
    { label: 'Manufacturer name and address', done: product.manufacturerName.trim().length >= 2 && product.manufacturerAddress.trim().length >= 5 },
    { label: 'At least one active variant', done: activeVariants.length > 0 },
  ];
  if (schema) {
    for (const role of schema.requiredMediaRoles) {
      items.push({ label: MEDIA_ROLE_LABELS[role], done: product.media.some((media) => media.role === role && media.moderationStatus !== 'REJECTED') });
    }
    const compliance = validateCompliance(schema, { ...product.complianceAttributes, ...productLevelAttributes(product) });
    items.push({ label: 'Compliance details complete', done: compliance.ok });
  }
  return items;
}

const REVIEW_SUBJECT = { product: 'this listing', batch: 'this batch' } as const;

/**
 * Review outcome for a product or batch, read from its status. The API keeps the reviewer's notes on
 * the moderation case and has no seller route for it yet, so this says what happened and what to do
 * next without quoting the notes.
 */
export function ModerationFeedback({ subject, status }: { subject: keyof typeof REVIEW_SUBJECT; status: string }) {
  const noun = REVIEW_SUBJECT[subject];
  if (status === 'CHANGES_REQUESTED') {
    return (
      <Notice tone="warning">
        A reviewer asked for changes to {noun}. Make the changes and submit it again. Reviewer notes aren&apos;t shown in the workspace yet: contact support if you need them.
      </Notice>
    );
  }
  if (status === 'REJECTED') {
    return <Notice>A reviewer rejected {noun}, and it can&apos;t be submitted again. Contact support if you think this is a mistake.</Notice>;
  }
  return null;
}

/** Submit for review: readiness list, unticked accuracy confirmation, optional note (Plan 02 §4.5). */
export function SubmitSection({
  product,
  schema,
  onSubmitted,
}: {
  product: ProductDetailDto;
  schema: CategoryComplianceSchemaResponse | null;
  onSubmitted: (next: ProductDetailDto) => void;
}) {
  const { api, can } = useSellerOrg();
  const { notify } = useNotify();
  const submit = useAction();
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const readiness = productReadiness(product, schema);
  const ready = readiness.every((item) => item.done);
  const submittable = product.status === 'DRAFT' || product.status === 'CHANGES_REQUESTED' || (product.status === 'APPROVED' && product.currentRevision > product.approvedRevision);

  async function onSubmit() {
    const result = await submit.run(() => api.catalog.submitProduct(product.id, { confirmAccuracy: true, ...(note.trim() ? { noteToReviewer: note.trim() } : {}) }));
    if (result.ok) {
      notify('Submitted for review. We usually reply within 1 working day.');
      onSubmitted(result.value);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <ul className="flex flex-col gap-gutter-xs">
        {readiness.map((item) => (
          <li key={item.label} className="flex items-center gap-gutter-sm font-body text-body-md">
            <span aria-hidden="true" className={item.done ? 'text-success' : 'text-muted'}>
              {item.done ? '✓' : '○'}
            </span>
            <span className={item.done ? 'text-cloud' : 'text-muted'}>{item.label}</span>
            <span className="sr-only">{item.done ? 'done' : 'to do'}</span>
          </li>
        ))}
      </ul>
      {product.status === 'IN_REVIEW' ? <Notice tone="info">This product is in review. You can edit it again once the review is done.</Notice> : null}
      {submittable && can('product:submit') ? (
        <div className="flex flex-col gap-gutter-sm">
          <Textarea id="p-note" label="Note to reviewer (optional)" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          <CheckboxField
            id="p-confirm"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            label="I confirm the product details, images and claims are accurate and match what buyers will receive."
          />
          <Notice error={submit.error} />
          <div>
            <Button disabled={!confirmed || !ready} loading={submit.pending} onClick={() => void onSubmit()}>
              Submit for review
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
