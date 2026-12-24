'use client';

import { Input, Select } from '@hunchlabs/ui';
import { INDIAN_STATE_OPTIONS } from '@/lib/public-data/india';
import { friendlyValidationMessage } from '@/lib/validation-messages';

export interface AddressValue {
  line1: string;
  line2: string;
  city: string;
  district: string;
  stateCode: string;
  pincode: string;
}

export const EMPTY_ADDRESS: AddressValue = { line1: '', line2: '', city: '', district: '', stateCode: '', pincode: '' };

export function addressFromDto(
  dto: { line1: string; line2: string | null; city: string; district: string | null; stateCode: string; pincode: string } | null | undefined,
): AddressValue {
  if (!dto) return { ...EMPTY_ADDRESS };
  return { line1: dto.line1, line2: dto.line2 ?? '', city: dto.city, district: dto.district ?? '', stateCode: dto.stateCode, pincode: dto.pincode };
}

/** Body for `organisationAddressInputSchema` (optional fields omitted when empty). */
export function addressToInput(value: AddressValue) {
  return {
    line1: value.line1.trim(),
    ...(value.line2.trim() ? { line2: value.line2.trim() } : {}),
    city: value.city.trim(),
    ...(value.district.trim() ? { district: value.district.trim() } : {}),
    stateCode: value.stateCode,
    pincode: value.pincode.trim(),
  };
}

export function isAddressFilled(value: AddressValue): boolean {
  return Boolean(value.line1.trim() || value.city.trim() || value.pincode.trim());
}

/** Indian postal address fields. `errors` keys: line1, city, stateCode, pincode … (relative). */
export function AddressFields({
  idPrefix,
  value,
  onChange,
  errors = {},
  disabled,
}: {
  idPrefix: string;
  value: AddressValue;
  onChange: (next: AddressValue) => void;
  errors?: Record<string, string | undefined>;
  disabled?: boolean;
}) {
  const set = (key: keyof AddressValue) => (event: { target: { value: string } }) => onChange({ ...value, [key]: event.target.value });
  return (
    <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
      <div className="md:col-span-2">
        <Input id={`${idPrefix}-line1`} label="Address line 1" required value={value.line1} onChange={set('line1')} error={errors.line1} disabled={disabled} autoComplete="address-line1" />
      </div>
      <div className="md:col-span-2">
        <Input id={`${idPrefix}-line2`} label="Address line 2" value={value.line2} onChange={set('line2')} error={errors.line2} disabled={disabled} autoComplete="address-line2" />
      </div>
      <Input id={`${idPrefix}-city`} label="City" required value={value.city} onChange={set('city')} error={errors.city} disabled={disabled} autoComplete="address-level2" />
      <Input id={`${idPrefix}-district`} label="District" value={value.district} onChange={set('district')} error={errors.district} disabled={disabled} />
      <Select id={`${idPrefix}-state`} label="State" required value={value.stateCode} onChange={set('stateCode')} error={errors.stateCode} disabled={disabled}>
        <option value="">Choose…</option>
        {INDIAN_STATE_OPTIONS.map((state) => (
          <option key={state.code} value={state.code}>
            {state.name}
          </option>
        ))}
      </Select>
      <Input
        id={`${idPrefix}-pincode`}
        label="PIN code"
        required
        inputMode="numeric"
        maxLength={6}
        value={value.pincode}
        onChange={(event) => onChange({ ...value, pincode: event.target.value.replace(/\D/g, '').slice(0, 6) })}
        error={errors.pincode}
        disabled={disabled}
        autoComplete="postal-code"
      />
    </div>
  );
}

/** Zod issues → `{ "a.b": message }` (first message per path). */
export function issuesToErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || 'form';
    if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
  }
  return errors;
}

/** Errors under a prefix, with the prefix removed (`registeredAddress.city` → `city`). */
export function errorsUnder(errors: Record<string, string>, prefix: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, message] of Object.entries(errors)) {
    if (key.startsWith(`${prefix}.`)) result[key.slice(prefix.length + 1)] = message;
  }
  return result;
}
