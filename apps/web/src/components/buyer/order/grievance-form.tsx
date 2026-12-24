'use client';

import { useState } from 'react';
import { createGrievanceSchema, grievanceCategorySchema, type GrievanceCategory, type GrievanceDto } from '@hunchlabs/contracts';
import { Button, FileDropzone, Input, Select, Textarea, UploadedFileRow } from '@hunchlabs/ui';
import { issuesToErrors } from '@/components/seller/fields';
import { Notice, useAction } from '@/components/seller/ui';
import { useUpload } from '@/hooks/use-upload';
import { getBrowserApi } from '@/lib/api/browser';
import { apiFieldErrors } from '@/lib/api/errors';
import { formatIstDateTime } from '@/lib/public-data/format';

const CATEGORY_LABELS: Record<GrievanceCategory, string> = {
  NOT_DELIVERED: 'It hasn’t arrived',
  DAMAGED: 'It arrived damaged',
  WRONG_ITEM: 'Wrong item or size',
  QUALITY: 'A quality problem',
  REFUND_DELAY: 'My refund is late',
  LISTING_CONCERN: 'Something on the page was wrong',
  OTHER: 'Something else',
};

/** Grievance form (CP E-Com Rules): the ticket number comes back at once. */
export function GrievanceForm({ preorderId, batchId, defaultCategory }: { preorderId: string; batchId: string; defaultCategory?: GrievanceCategory }) {
  const submit = useAction();
  const upload = useUpload(getBrowserApi().catalog, 'GRIEVANCE_EVIDENCE');
  const [category, setCategory] = useState<GrievanceCategory | ''>(defaultCategory ?? '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<GrievanceDto | null>(null);

  async function onSubmit() {
    const parsed = createGrievanceSchema.safeParse({ category, preorderId, batchId, subject: subject.trim(), description: description.trim(), evidenceAssetIds: upload.assetIds });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await submit.run(() => getBrowserApi().buyer.createGrievance(parsed.data));
    if (result.ok) setCreated(result.value);
    else setErrors(apiFieldErrors(result.error));
  }

  if (created) {
    return (
      <Notice tone="info">
        Ticket {created.ticketNumber} is open. The maker and our grievance officer will reply by {formatIstDateTime(created.acknowledgeBy)}, and we aim to resolve it by {formatIstDateTime(created.resolveBy)}.
      </Notice>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Select id="gr-category" label="What went wrong?" required value={category} onChange={(e) => setCategory(e.target.value as GrievanceCategory)} error={errors.category}>
        <option value="">Choose…</option>
        {grievanceCategorySchema.options.map((option) => (
          <option key={option} value={option}>
            {CATEGORY_LABELS[option]}
          </option>
        ))}
      </Select>
      <Input id="gr-subject" label="Subject" required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} error={errors.subject} />
      <Textarea id="gr-description" label="Tell us what happened" required rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} hint="At least 20 characters. Include dates and what you would like us to do." />
      <FileDropzone label="Photos (optional, up to 10)" accept="image/jpeg,image/png,image/webp,application/pdf" multiple disabled={upload.uploading} status={upload.uploading ? 'uploading' : 'idle'} onFiles={(files) => void upload.upload(files.slice(0, 10))} />
      {upload.items.map((item) => (
        <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
      ))}
      <Notice error={submit.error} />
      <div>
        <Button loading={submit.pending} disabled={upload.uploading} onClick={() => void onSubmit()}>
          Send
        </Button>
      </div>
    </div>
  );
}
