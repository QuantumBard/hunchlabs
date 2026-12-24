'use client';

import { useState } from 'react';
import { createAddressSchema, normaliseIndianMobile, type AddressDto, type ServiceabilityDto } from '@hunchlabs/contracts';
import { Button, CheckboxField, Input, Select } from '@hunchlabs/ui';
import { issuesToErrors } from '@/components/seller/fields';
import { Notice, QueryState, useAction } from '@/components/seller/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { getBrowserApi } from '@/lib/api/browser';
import { apiFieldErrors } from '@/lib/api/errors';
import { INDIAN_STATE_OPTIONS, stateName } from '@/lib/public-data/india';
import { serviceabilityProblem } from './machine';

interface AddressDraft {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  stateCode: string;
  pincode: string;
  isDefault: boolean;
}

function AddressForm({
  batchId,
  pincode,
  phoneE164,
  onCreated,
  onCancel,
}: {
  batchId: string;
  pincode: string;
  phoneE164: string | null;
  onCreated: (address: AddressDto) => void;
  onCancel?: () => void;
}) {
  const save = useAction();
  const [draft, setDraft] = useState<AddressDraft>({ name: '', phone: phoneE164?.replace(/^\+91/, '') ?? '', line1: '', line2: '', landmark: '', city: '', stateCode: '', pincode, isDefault: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pinCheck, setPinCheck] = useState<ServiceabilityDto | null>(null);
  const set = <K extends keyof AddressDraft>(key: K, value: AddressDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  // Only describe the PIN that is in the field now.
  const pinProblem = pinCheck && pinCheck.pincode === draft.pincode ? serviceabilityProblem(pinCheck) : null;

  /** Early warning when this batch can't deliver to a new address's PIN; the quote re-checks it anyway. */
  async function checkPincode(pin: string) {
    if (!/^[1-9]\d{5}$/.test(pin) || pinCheck?.pincode === pin) return;
    try {
      setPinCheck(await getBrowserApi().storefront.serviceability(batchId, pin));
    } catch {
      // A convenience only: the server validates the PIN on save and the quote checks delivery.
    }
  }

  async function onSubmit() {
    const parsed = createAddressSchema.safeParse({
      name: draft.name.trim(),
      phoneE164: normaliseIndianMobile(draft.phone) ?? draft.phone.trim(),
      line1: draft.line1.trim(),
      ...(draft.line2.trim() ? { line2: draft.line2.trim() } : {}),
      ...(draft.landmark.trim() ? { landmark: draft.landmark.trim() } : {}),
      city: draft.city.trim(),
      stateCode: draft.stateCode,
      pincode: draft.pincode,
      isDefault: draft.isDefault,
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const result = await save.run(() => getBrowserApi().buyer.createAddress(parsed.data));
    if (result.ok) onCreated(result.value);
    else setErrors(apiFieldErrors(result.error));
  }

  return (
    <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
      <Input id="addr-name" label="Full name" autoComplete="name" value={draft.name} onChange={(e) => set('name', e.target.value)} error={errors.name} />
      <Input id="addr-phone" type="tel" inputMode="numeric" label="Mobile number for delivery" autoComplete="tel-national" value={draft.phone} onChange={(e) => set('phone', e.target.value)} error={errors.phoneE164} />
      <Input id="addr-line1" label="House, building, street" autoComplete="address-line1" className="sm:col-span-2" value={draft.line1} onChange={(e) => set('line1', e.target.value)} error={errors.line1} />
      <Input id="addr-line2" label="Area, locality (optional)" autoComplete="address-line2" value={draft.line2} onChange={(e) => set('line2', e.target.value)} error={errors.line2} />
      <Input id="addr-landmark" label="Landmark (optional)" value={draft.landmark} onChange={(e) => set('landmark', e.target.value)} error={errors.landmark} />
      <Input
        id="addr-pincode"
        label="PIN code"
        inputMode="numeric"
        autoComplete="postal-code"
        maxLength={6}
        value={draft.pincode}
        onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
        onBlur={(e) => void checkPincode(e.target.value)}
        error={errors.pincode}
      />
      <Input id="addr-city" label="City" autoComplete="address-level2" value={draft.city} onChange={(e) => set('city', e.target.value)} error={errors.city} />
      <Select id="addr-state" label="State" value={draft.stateCode} onChange={(e) => set('stateCode', e.target.value)} error={errors.stateCode}>
        <option value="">Choose…</option>
        {INDIAN_STATE_OPTIONS.map((option) => (
          <option key={option.code} value={option.code}>
            {option.name}
          </option>
        ))}
      </Select>
      {pinProblem ? (
        <Notice tone="warning" className="sm:col-span-2">
          {pinProblem}
        </Notice>
      ) : null}
      <CheckboxField id="addr-default" checked={draft.isDefault} onChange={(e) => set('isDefault', e.target.checked)} label="Save as my default address" className="sm:col-span-2" />
      <Notice error={save.error} className="sm:col-span-2" />
      <div className="flex gap-gutter-sm sm:col-span-2">
        <Button loading={save.pending} onClick={() => void onSubmit()}>
          Deliver here
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function formatAddress(address: AddressDto): string {
  return [address.line1, address.line2, address.landmark, `${address.city}, ${stateName(address.stateCode)} ${address.pincode}`].filter(Boolean).join(', ');
}

/** Choose a saved address or add one; the server quote re-checks delivery for it. */
export function AddressStep({
  batchId,
  pincode,
  phoneE164,
  selectedId,
  onSelect,
}: {
  batchId: string;
  pincode: string;
  phoneE164: string | null;
  selectedId: string | null;
  onSelect: (address: AddressDto) => void;
}) {
  const addresses = useApiQuery<AddressDto[]>('my-addresses', (signal) => getBrowserApi().buyer.addresses({ signal }));
  const [adding, setAdding] = useState(false);
  return (
    <QueryState query={addresses} loadingLabel="Loading your addresses">
      {(list) =>
        list.length === 0 || adding ? (
          <AddressForm
            batchId={batchId}
            pincode={pincode}
            phoneE164={phoneE164}
            onCreated={(address) => {
              addresses.setData((current) => [...(current ?? []), address]);
              setAdding(false);
              onSelect(address);
            }}
            {...(list.length > 0 ? { onCancel: () => setAdding(false) } : {})}
          />
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            <ul className="flex flex-col gap-gutter-sm" aria-label="Saved addresses">
              {list.map((address) => {
                const matches = address.pincode === pincode;
                return (
                  <li key={address.id} className={`flex flex-wrap items-center justify-between gap-gutter-sm rounded-sm border p-gutter-md ${selectedId === address.id ? 'border-accent-red' : 'border-slate'}`}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-label text-label-lg text-cloud">{address.name}</span>
                      <span className="font-body text-body-md text-muted">{formatAddress(address)}</span>
                      {!matches ? <span className="font-label text-label-sm text-muted">Different PIN from the one you checked: we&apos;ll re-check delivery.</span> : null}
                    </div>
                    <Button size="sm" variant={matches ? 'primary' : 'secondary'} onClick={() => onSelect(address)}>
                      Deliver here
                    </Button>
                  </li>
                );
              })}
            </ul>
            <div>
              <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
                Add a new address
              </Button>
            </div>
          </div>
        )
      }
    </QueryState>
  );
}
