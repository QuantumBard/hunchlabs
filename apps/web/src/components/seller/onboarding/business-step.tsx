'use client';

import { useState, type FormEvent } from 'react';
import {
  gstRegistrationModeSchema,
  legalEntityTypeSchema,
  updateSellerProfileSchema,
  type GstRegistrationMode,
  type KycCheckDto,
  type LegalEntityType,
  type SellerProfileDto,
} from '@hunchlabs/contracts';
import { Button, CheckboxField, Input, Select, StatusBadge, humaniseEnum } from '@hunchlabs/ui';
import type { KycCheckKind } from '@hunchlabs/api-client';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useNotify } from '@/hooks/use-notify';
import { apiFieldErrors } from '@/lib/api/errors';
import { AddressFields, addressFromDto, addressToInput, errorsUnder, isAddressFilled, issuesToErrors, type AddressValue } from '../fields';
import { Notice, useAction } from '../ui';

const GST_MODE_HINT: Record<GstRegistrationMode, string> = {
  REGULAR: 'You charge GST and file regular returns.',
  COMPOSITION: 'You are under the composition scheme (bill of supply, no GST charged to buyers).',
  UNREGISTERED_ENROLLED: 'Not GST-registered, with an e-commerce enrolment ID. You can only ship within your home state.',
};

function CheckResult({ check }: { check: KycCheckDto | null }) {
  if (!check) return null;
  const summary = Object.entries(check.resultSummary).filter(([, value]) => value !== null);
  return (
    <div className="flex flex-wrap items-center gap-gutter-sm font-label text-label-sm text-muted" role="status">
      <StatusBadge kind="kycCheck" status={check.status} />
      {check.nameMatchScore !== null ? <span>Name match {check.nameMatchScore}/100</span> : null}
      {summary.map(([key, value]) => (
        <span key={key}>
          {humaniseEnum(key)}: {String(value)}
        </span>
      ))}
    </div>
  );
}

/** Step 1: legal identity, tax registration and addresses (Plan 02 §3.1 steps 2–3). */
export function BusinessStep({ profile, onSaved }: { profile: SellerProfileDto; onSaved: (next: SellerProfileDto) => void }) {
  const { api, can } = useSellerOrg();
  const { notify } = useNotify();
  const editable = can('seller_profile:manage');
  const save = useAction();
  const checkAction = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Partial<Record<KycCheckKind, KycCheckDto>>>({});

  const [legalName, setLegalName] = useState(profile.legalName ?? '');
  const [tradeName, setTradeName] = useState(profile.tradeName ?? '');
  const [entity, setEntity] = useState<LegalEntityType | ''>(profile.legalEntityType ?? '');
  const [pan, setPan] = useState('');
  const [gstMode, setGstMode] = useState<GstRegistrationMode | ''>(profile.gstMode ?? '');
  const [gstin, setGstin] = useState(profile.gstin ?? '');
  const [enrolmentId, setEnrolmentId] = useState(profile.gstEnrolmentId ?? '');
  const [cin, setCin] = useState(profile.cinOrLlpin ?? '');
  const [udyam, setUdyam] = useState(profile.udyamNumber ?? '');
  const [registered, setRegistered] = useState<AddressValue>(addressFromDto(profile.registeredAddress));
  const [pickup, setPickup] = useState<AddressValue>(addressFromDto(profile.pickupAddress));
  const [returns, setReturns] = useState<AddressValue>(addressFromDto(profile.returnAddress));
  const [pickupSame, setPickupSame] = useState(false);
  const [returnSame, setReturnSame] = useState(false);

  const needsCin = entity === 'LLP' || entity === 'PRIVATE_LIMITED' || entity === 'ONE_PERSON_COMPANY' || entity === 'PUBLIC_LIMITED';

  async function runCheck(kind: KycCheckKind) {
    const result = await checkAction.run(() => {
      switch (kind) {
        case 'pan':
          return api.sellers.checkPan({ pan: pan.trim().toUpperCase(), nameOnPan: legalName.trim() });
        case 'gstin':
          return api.sellers.checkGstin({ gstin: gstin.trim().toUpperCase() });
        case 'cin':
          return api.sellers.checkCin({ cinOrLlpin: cin.trim().toUpperCase() });
        case 'udyam':
          return api.sellers.checkUdyam({ udyamNumber: udyam.trim().toUpperCase() });
        default:
          throw new Error('Unsupported check');
      }
    });
    if (result.ok) setChecks((current) => ({ ...current, [kind]: result.value }));
    else setErrors((current) => ({ ...current, ...apiFieldErrors(result.error) }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, unknown> = {};
    if (legalName.trim()) body.legalName = legalName.trim();
    body.tradeName = tradeName.trim() ? tradeName.trim() : null;
    if (entity) body.legalEntityType = entity;
    if (pan.trim()) body.pan = pan.trim().toUpperCase();
    if (gstMode) body.gstMode = gstMode;
    if (gstMode === 'UNREGISTERED_ENROLLED') {
      body.gstin = null;
      body.gstEnrolmentId = enrolmentId.trim() ? enrolmentId.trim().toUpperCase() : null;
    } else if (gstMode) {
      body.gstin = gstin.trim() ? gstin.trim().toUpperCase() : null;
      body.gstEnrolmentId = null;
    }
    if (registered.stateCode) body.gstStateCode = registered.stateCode;
    body.cinOrLlpin = needsCin && cin.trim() ? cin.trim().toUpperCase() : null;
    body.udyamNumber = udyam.trim() ? udyam.trim().toUpperCase() : null;
    if (isAddressFilled(registered)) body.registeredAddress = addressToInput(registered);
    const pickupValue = pickupSame ? registered : pickup;
    const returnValue = returnSame ? registered : returns;
    if (isAddressFilled(pickupValue)) body.pickupAddress = addressToInput(pickupValue);
    if (isAddressFilled(returnValue)) body.returnAddress = addressToInput(returnValue);

    const parsed = updateSellerProfileSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => api.sellers.updateProfile(parsed.data));
    if (result.ok) {
      setPan('');
      notify('Business details saved.');
      onSaved(result.value);
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <form className="flex flex-col gap-gutter-lg" onSubmit={onSubmit} noValidate>
      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Legal details</legend>
        <Input id="kyb-legal-name" label="Legal name (as on PAN)" required value={legalName} onChange={(e) => setLegalName(e.target.value)} error={errors.legalName} />
        <Input id="kyb-trade-name" label="Trade name (if different)" value={tradeName} onChange={(e) => setTradeName(e.target.value)} error={errors.tradeName} />
        <Select id="kyb-entity" label="Business type" required value={entity} onChange={(e) => setEntity(e.target.value as LegalEntityType)} error={errors.legalEntityType}>
          <option value="">Choose…</option>
          {legalEntityTypeSchema.options.map((option) => (
            <option key={option} value={option}>
              {humaniseEnum(option)}
            </option>
          ))}
        </Select>
        <div className="flex flex-col gap-gutter-xs">
          <Input
            id="kyb-pan"
            label="PAN"
            required={!profile.panLast4}
            value={pan}
            onChange={(e) => setPan(e.target.value.toUpperCase())}
            maxLength={10}
            autoComplete="off"
            error={errors.pan}
            hint={profile.panLast4 ? `On file: ending ${profile.panLast4}. Enter it again only to change it.` : 'We never show your full PAN again after saving.'}
          />
          <div className="flex items-center gap-gutter-sm">
            <Button size="sm" variant="secondary" disabled={!pan || !legalName} loading={checkAction.pending} onClick={() => void runCheck('pan')}>
              Verify PAN
            </Button>
            <CheckResult check={checks.pan ?? null} />
          </div>
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-gutter-md md:grid-cols-2" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Tax registration</legend>
        <Select
          id="kyb-gst-mode"
          label="GST status"
          required
          value={gstMode}
          onChange={(e) => setGstMode(e.target.value as GstRegistrationMode)}
          error={errors.gstMode}
          hint={gstMode ? GST_MODE_HINT[gstMode] : undefined}
        >
          <option value="">Choose…</option>
          {gstRegistrationModeSchema.options.map((option) => (
            <option key={option} value={option}>
              {option === 'UNREGISTERED_ENROLLED' ? 'Not registered (enrolled)' : humaniseEnum(option)}
            </option>
          ))}
        </Select>
        {gstMode === 'UNREGISTERED_ENROLLED' ? (
          <Input id="kyb-enrolment" label="GST enrolment ID" required value={enrolmentId} onChange={(e) => setEnrolmentId(e.target.value.toUpperCase())} error={errors.gstEnrolmentId} />
        ) : gstMode ? (
          <div className="flex flex-col gap-gutter-xs">
            <Input id="kyb-gstin" label="GSTIN" required value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} error={errors.gstin} />
            <div className="flex items-center gap-gutter-sm">
              <Button size="sm" variant="secondary" disabled={gstin.length !== 15} loading={checkAction.pending} onClick={() => void runCheck('gstin')}>
                Check GSTIN
              </Button>
              <CheckResult check={checks.gstin ?? null} />
            </div>
          </div>
        ) : null}
        {needsCin ? (
          <div className="flex flex-col gap-gutter-xs">
            <Input id="kyb-cin" label={entity === 'LLP' ? 'LLPIN' : 'CIN'} required value={cin} onChange={(e) => setCin(e.target.value.toUpperCase())} error={errors.cinOrLlpin} />
            <div className="flex items-center gap-gutter-sm">
              <Button size="sm" variant="secondary" disabled={!cin} loading={checkAction.pending} onClick={() => void runCheck('cin')}>
                Check with MCA
              </Button>
              <CheckResult check={checks.cin ?? null} />
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-gutter-xs">
          <Input id="kyb-udyam" label="Udyam number (optional)" value={udyam} onChange={(e) => setUdyam(e.target.value.toUpperCase())} error={errors.udyamNumber} />
          {udyam ? (
            <div className="flex items-center gap-gutter-sm">
              <Button size="sm" variant="secondary" loading={checkAction.pending} onClick={() => void runCheck('udyam')}>
                Check Udyam
              </Button>
              <CheckResult check={checks.udyam ?? null} />
            </div>
          ) : null}
        </div>
      </fieldset>
      <Notice error={checkAction.error} />

      <fieldset className="flex flex-col gap-gutter-md" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Registered address</legend>
        <p className="font-body text-body-md text-muted">Shown on every batch page and invoice, as the law requires.</p>
        <AddressFields idPrefix="kyb-reg" value={registered} onChange={setRegistered} errors={errorsUnder(errors, 'registeredAddress')} />
      </fieldset>

      <fieldset className="flex flex-col gap-gutter-md" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Pickup address</legend>
        <CheckboxField id="kyb-pickup-same" label="Same as registered address" checked={pickupSame} onChange={(e) => setPickupSame(e.target.checked)} />
        {pickupSame ? null : <AddressFields idPrefix="kyb-pickup" value={pickup} onChange={setPickup} errors={errorsUnder(errors, 'pickupAddress')} />}
      </fieldset>

      <fieldset className="flex flex-col gap-gutter-md" disabled={!editable}>
        <legend className="mb-gutter-sm font-title text-title-md text-cloud">Return address</legend>
        <CheckboxField id="kyb-return-same" label="Same as registered address" checked={returnSame} onChange={(e) => setReturnSame(e.target.checked)} />
        {returnSame ? null : <AddressFields idPrefix="kyb-return" value={returns} onChange={setReturns} errors={errorsUnder(errors, 'returnAddress')} />}
      </fieldset>

      {errors.form ? <Notice>{errors.form}</Notice> : null}
      <Notice error={save.error} />
      {editable ? (
        <div>
          <Button type="submit" loading={save.pending}>
            Save business details
          </Button>
        </div>
      ) : (
        <Notice tone="info">Only owners and admins can edit verification details.</Notice>
      )}
    </form>
  );
}
