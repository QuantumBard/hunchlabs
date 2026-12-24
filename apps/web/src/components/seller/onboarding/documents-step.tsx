'use client';

import { useState, type FormEvent } from 'react';
import {
  complianceLicenceTypeSchema,
  kybDocumentTypeSchema,
  upsertComplianceLicenceSchema,
  type ComplianceLicenceDto,
  type ComplianceLicenceType,
  type KybDocumentDto,
  type KybDocumentType,
  type LegalEntityType,
} from '@hunchlabs/contracts';
import { Button, FileDropzone, Input, Select, StatusBadge, UploadedFileRow, humaniseEnum } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useUpload } from '@/hooks/use-upload';
import { apiFieldErrors } from '@/lib/api/errors';
import { formatIstDate, istEndOfDayIso, istStartOfDayIso } from '@/lib/public-data/format';
import { issuesToErrors } from '../fields';
import { DataTable, Notice, QueryState, useAction } from '../ui';

const DOC_LABELS: Record<KybDocumentType, string> = {
  PARTNERSHIP_DEED: 'Partnership deed',
  LLP_AGREEMENT: 'LLP agreement',
  CERTIFICATE_OF_INCORPORATION: 'Certificate of incorporation',
  BOARD_RESOLUTION: 'Board resolution',
  AUTHORISATION_LETTER: 'Authorisation letter',
  GST_CERTIFICATE: 'GST certificate',
  UDYAM_CERTIFICATE: 'Udyam certificate',
  SHOP_LICENCE: 'Shop and establishment licence',
  FSSAI_CERTIFICATE: 'FSSAI certificate',
  CANCELLED_CHEQUE: 'Cancelled cheque',
  ADDRESS_PROOF: 'Address proof',
  MOQ_QUOTATION: 'Supplier quotation for minimum order',
  OTHER: 'Other',
};

/** Documents usually asked for by entity type (Plan 02 §3.2). Guidance only; reviewers may ask for more. */
export function suggestedDocuments(entity: LegalEntityType | null): KybDocumentType[] {
  const base: KybDocumentType[] = ['CANCELLED_CHEQUE', 'ADDRESS_PROOF'];
  switch (entity) {
    case 'PARTNERSHIP':
      return ['PARTNERSHIP_DEED', 'AUTHORISATION_LETTER', ...base];
    case 'LLP':
      return ['LLP_AGREEMENT', 'CERTIFICATE_OF_INCORPORATION', 'AUTHORISATION_LETTER', ...base];
    case 'PRIVATE_LIMITED':
    case 'ONE_PERSON_COMPANY':
    case 'PUBLIC_LIMITED':
      return ['CERTIFICATE_OF_INCORPORATION', 'BOARD_RESOLUTION', ...base];
    default:
      return base;
  }
}

/**
 * Opens a KYB document through `GET /seller-profile/documents/:id/url` (short-lived, audited). The tab
 * opens on click so pop-up blockers allow it, then follows the signed URL once it arrives.
 */
function ViewDocumentButton({ documentId, label }: { documentId: string; label: string }) {
  const { api } = useSellerOrg();
  const view = useAction();

  async function open() {
    const tab = window.open('about:blank', '_blank');
    const result = await view.run(() => api.sellers.documentUrl(documentId));
    if (result.ok && tab) {
      tab.opener = null;
      tab.location.href = result.value.url;
    } else {
      tab?.close();
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Button size="sm" variant="ghost" loading={view.pending} onClick={() => void open()} aria-label={`View ${label}`}>
        View
      </Button>
      {view.error ? <span className="font-label text-label-sm text-accent-red">Couldn&apos;t open it. Try again.</span> : null}
    </span>
  );
}

function DocumentsUpload({ entity }: { entity: LegalEntityType | null }) {
  const { api, can, orgSlug } = useSellerOrg();
  const { notify } = useNotify();
  const editable = can('seller_profile:manage');
  const documents = useApiQuery<KybDocumentDto[]>(`kyb-docs:${orgSlug}`, (signal) => api.sellers.documents({ signal }));
  const [docType, setDocType] = useState<KybDocumentType | ''>('');
  const upload = useUpload(api.catalog, 'KYB_DOC');
  const attach = useAction();
  const suggested = suggestedDocuments(entity);
  const have = new Set((documents.data ?? []).filter((doc) => doc.status !== 'REJECTED').map((doc) => doc.docType));

  async function onFiles(files: File[]) {
    if (!docType) return;
    const assets = await upload.upload(files);
    for (const asset of assets) {
      const result = await attach.run(() => api.sellers.attachDocument({ docType, assetId: asset.id }));
      if (!result.ok) return;
    }
    if (assets.length) {
      notify(`${DOC_LABELS[docType]} added.`);
      upload.reset();
      documents.reload();
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-title text-title-md text-cloud">Business documents</h3>
        <p className="font-body text-body-md text-muted">
          Usually needed for your business type: {suggested.map((type) => `${DOC_LABELS[type]}${have.has(type) ? ' (added)' : ''}`).join(', ')}.
        </p>
      </div>
      <QueryState query={documents} loadingLabel="Loading documents">
        {(docs) => (
          <DataTable
            caption="Uploaded documents"
            columns={editable ? ['Document', 'Status', 'Added', 'Note', 'File'] : ['Document', 'Status', 'Added', 'Note']}
            empty="No documents uploaded yet."
            rows={docs.map((doc) => {
              const cells = [DOC_LABELS[doc.docType], <StatusBadge key="s" kind="document" status={doc.status} />, formatIstDate(doc.createdAt), doc.rejectionReason ?? '—'];
              // Signed document URLs need seller_profile:manage, the same permission as uploading.
              return { key: doc.id, cells: editable ? [...cells, <ViewDocumentButton key="v" documentId={doc.id} label={DOC_LABELS[doc.docType]} />] : cells };
            })}
          />
        )}
      </QueryState>
      {editable ? (
        <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Select id="kyb-doc-type" label="Document type" value={docType} onChange={(e) => setDocType(e.target.value as KybDocumentType)}>
            <option value="">Choose…</option>
            {kybDocumentTypeSchema.options.map((type) => (
              <option key={type} value={type}>
                {DOC_LABELS[type]}
              </option>
            ))}
          </Select>
          <FileDropzone
            label="Upload PDF or photo"
            hint="PDF up to 15 MB, or JPG/PNG/WebP up to 10 MB."
            accept="application/pdf,image/jpeg,image/png,image/webp"
            disabled={!docType || upload.uploading || attach.pending}
            status={upload.uploading ? 'uploading' : 'idle'}
            onFiles={(files) => void onFiles(files)}
          />
        </div>
      ) : null}
      {upload.items.map((item) => (
        <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
      ))}
      <Notice error={attach.error} />
    </div>
  );
}

function LicenceForm({ onSaved }: { onSaved: () => void }) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const save = useAction();
  const upload = useUpload(api.catalog, 'KYB_DOC');
  const [licenceType, setLicenceType] = useState<ComplianceLicenceType | ''>('');
  const [number, setNumber] = useState('');
  const [issuedTo, setIssuedTo] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const documentAssetId = upload.assetIds[0];
    const parsed = upsertComplianceLicenceSchema.safeParse({
      licenceType,
      number: number.trim(),
      issuedTo: issuedTo.trim(),
      ...(validFrom ? { validFrom: istStartOfDayIso(validFrom) } : {}),
      ...(validUntil ? { validUntil: istEndOfDayIso(validUntil) } : {}),
      ...(documentAssetId ? { documentAssetId } : {}),
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => api.sellers.upsertLicence(parsed.data));
    if (result.ok) {
      notify('Licence saved.');
      setNumber('');
      setIssuedTo('');
      setValidFrom('');
      setValidUntil('');
      upload.reset();
      onSaved();
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <form className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" onSubmit={onSubmit} noValidate>
      <Select id="lic-type" label="Licence" required value={licenceType} onChange={(e) => setLicenceType(e.target.value as ComplianceLicenceType)} error={errors.licenceType}>
        <option value="">Choose…</option>
        {complianceLicenceTypeSchema.options.map((type) => (
          <option key={type} value={type}>
            {type === 'BIS_R_NUMBER' ? 'BIS registration (R-number)' : humaniseEnum(type)}
          </option>
        ))}
      </Select>
      <Input id="lic-number" label="Licence number" required value={number} onChange={(e) => setNumber(e.target.value)} error={errors.number} hint={licenceType === 'FSSAI' ? '14 digits' : undefined} />
      <Input id="lic-issued-to" label="Issued to" required value={issuedTo} onChange={(e) => setIssuedTo(e.target.value)} error={errors.issuedTo} />
      <div className="grid grid-cols-2 gap-gutter-sm">
        <Input id="lic-from" type="date" label="Valid from" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} error={errors.validFrom} />
        <Input id="lic-until" type="date" label="Valid until" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} error={errors.validUntil} />
      </div>
      <div className="md:col-span-2">
        <FileDropzone
          label="Licence copy (optional)"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          disabled={upload.uploading}
          status={upload.uploading ? 'uploading' : 'idle'}
          onFiles={(files) => void upload.upload(files.slice(0, 1))}
        />
        {upload.items.map((item) => (
          <UploadedFileRow key={item.key} name={item.name} sizeBytes={item.sizeBytes} status={item.status} detail={item.error ?? undefined} onRemove={() => upload.remove(item.key)} />
        ))}
      </div>
      <Notice error={save.error} className="md:col-span-2" />
      <div className="md:col-span-2">
        <Button type="submit" variant="secondary" loading={save.pending} disabled={upload.uploading}>
          Save licence
        </Button>
      </div>
    </form>
  );
}

function Licences() {
  const { api, can, orgSlug } = useSellerOrg();
  const licences = useApiQuery<ComplianceLicenceDto[]>(`licences:${orgSlug}`, (signal) => api.sellers.licences({ signal }));
  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-title text-title-md text-cloud">Category licences</h3>
        <p className="font-body text-body-md text-muted">Food makers need an FSSAI licence or registration. Add any licence your category requires.</p>
      </div>
      <QueryState query={licences} loadingLabel="Loading licences">
        {(rows) => (
          <DataTable
            caption="Licences"
            columns={['Licence', 'Number', 'Valid until', 'Status']}
            empty="No licences added."
            rows={rows.map((licence) => ({
              key: licence.id,
              cells: [
                humaniseEnum(licence.licenceType),
                licence.number,
                licence.validUntil ? formatIstDate(licence.validUntil) : '—',
                <StatusBadge key="s" kind="document" status={licence.verificationStatus} />,
              ],
            }))}
          />
        )}
      </QueryState>
      {can('seller_profile:manage') ? <LicenceForm onSaved={licences.reload} /> : null}
    </div>
  );
}

/** Step 3: KYB documents and category licences. */
export function DocumentsStep({ entity }: { entity: LegalEntityType | null }) {
  return (
    <div className="flex flex-col gap-gutter-xl">
      <DocumentsUpload entity={entity} />
      <Licences />
    </div>
  );
}
