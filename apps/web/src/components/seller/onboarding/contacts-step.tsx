'use client';

import { useState, type FormEvent } from 'react';
import { normaliseIndianMobile, updateSellerProfileSchema, type SellerProfileDto } from '@hunchlabs/contracts';
import { Button, Input } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import { issuesToErrors } from '../fields';
import { Notice, useAction } from '../ui';

function toE164(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return normaliseIndianMobile(trimmed) ?? trimmed;
}

/**
 * Step 2: public support and grievance contacts (CP E-Com Rules 5(3)(a), Plan 02 §4.4) and the
 * authorised signatory. These appear in the seller block on every batch page.
 */
export function ContactsStep({ profile, onSaved }: { profile: SellerProfileDto; onSaved: (next: SellerProfileDto) => void }) {
  const { api, can } = useSellerOrg();
  const { notify } = useNotify();
  const editable = can('seller_profile:manage');
  const save = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [supportEmail, setSupportEmail] = useState(profile.supportEmail ?? '');
  const [supportPhone, setSupportPhone] = useState(profile.supportPhoneE164 ?? '');
  const [grievanceName, setGrievanceName] = useState(profile.grievanceName ?? '');
  const [grievanceDesignation, setGrievanceDesignation] = useState(profile.grievanceDesignation ?? '');
  const [grievanceEmail, setGrievanceEmail] = useState(profile.grievanceEmail ?? '');
  const [grievancePhone, setGrievancePhone] = useState(profile.grievancePhoneE164 ?? '');
  const [signatoryName, setSignatoryName] = useState(profile.authorisedSignatoryName ?? '');
  const [signatoryDesignation, setSignatoryDesignation] = useState(profile.authorisedSignatoryDesignation ?? '');
  const [signatoryPan, setSignatoryPan] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const body = {
      contacts: {
        supportEmail: supportEmail.trim(),
        supportPhoneE164: toE164(supportPhone),
        grievanceName: grievanceName.trim(),
        ...(grievanceDesignation.trim() ? { grievanceDesignation: grievanceDesignation.trim() } : {}),
        grievanceEmail: grievanceEmail.trim(),
        grievancePhoneE164: toE164(grievancePhone),
      },
      ...(signatoryName.trim() ? { authorisedSignatoryName: signatoryName.trim() } : {}),
      ...(signatoryDesignation.trim() ? { authorisedSignatoryDesignation: signatoryDesignation.trim() } : {}),
      ...(signatoryPan.trim() ? { signatoryPan: signatoryPan.trim().toUpperCase() } : {}),
    };
    const parsed = updateSellerProfileSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => api.sellers.updateProfile(parsed.data));
    if (result.ok) {
      setSignatoryPan('');
      notify('Contacts saved.');
      onSaved(result.value);
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <form className="flex flex-col gap-gutter-lg" onSubmit={onSubmit} noValidate>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Customer support (shown to buyers)</legend>
        <Input id="kyb-support-email" type="email" label="Support email" required value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} error={errors['contacts.supportEmail']} />
        <Input id="kyb-support-phone" type="tel" label="Support phone" required value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} error={errors['contacts.supportPhoneE164']} hint="With country code, e.g. +91 98765 43210" />
      </fieldset>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Grievance officer (shown to buyers)</legend>
        <Input id="kyb-grievance-name" label="Name" required value={grievanceName} onChange={(e) => setGrievanceName(e.target.value)} error={errors['contacts.grievanceName']} />
        <Input id="kyb-grievance-designation" label="Designation" value={grievanceDesignation} onChange={(e) => setGrievanceDesignation(e.target.value)} error={errors['contacts.grievanceDesignation']} />
        <Input id="kyb-grievance-email" type="email" label="Email" required value={grievanceEmail} onChange={(e) => setGrievanceEmail(e.target.value)} error={errors['contacts.grievanceEmail']} />
        <Input id="kyb-grievance-phone" type="tel" label="Phone" required value={grievancePhone} onChange={(e) => setGrievancePhone(e.target.value)} error={errors['contacts.grievancePhoneE164']} />
      </fieldset>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Authorised signatory</legend>
        <Input id="kyb-signatory-name" label="Name" value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} error={errors.authorisedSignatoryName} />
        <Input id="kyb-signatory-designation" label="Designation" value={signatoryDesignation} onChange={(e) => setSignatoryDesignation(e.target.value)} error={errors.authorisedSignatoryDesignation} />
        <Input
          id="kyb-signatory-pan"
          label="Signatory PAN"
          value={signatoryPan}
          onChange={(e) => setSignatoryPan(e.target.value.toUpperCase())}
          maxLength={10}
          autoComplete="off"
          error={errors.signatoryPan}
          hint="Only needed when the signatory is not the PAN holder above."
        />
      </fieldset>
      <Notice error={save.error} />
      {editable ? (
        <div>
          <Button type="submit" loading={save.pending}>
            Save contacts
          </Button>
        </div>
      ) : null}
    </form>
  );
}
