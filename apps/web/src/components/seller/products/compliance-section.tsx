'use client';

import { useMemo, useState } from 'react';
import { parseComplianceAttributes, type CategoryComplianceSchemaResponse, type ProductDetailDto } from '@hunchlabs/contracts';
import { Button } from '@hunchlabs/ui';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { apiFieldErrors } from '@/lib/api/errors';
import { applyConstDefaults, buildComplianceFields, issuesToFieldErrors, type FieldSpec, type FormValues } from '../model/compliance-form';
import { Notice, useAction } from '../ui';
import { ComplianceFields } from './compliance-fields';

/** Party fields already captured on the product itself; copied in so the seller types them once. */
export const PRODUCT_LEVEL_KEYS = ['manufacturerName', 'manufacturerAddress', 'packerName', 'packerAddress', 'countryOfOrigin'] as const;

export function productLevelAttributes(product: Pick<ProductDetailDto, 'manufacturerName' | 'manufacturerAddress' | 'packerName' | 'packerAddress' | 'countryOfOrigin'>): FormValues {
  return {
    ...(product.manufacturerName ? { manufacturerName: product.manufacturerName } : {}),
    ...(product.manufacturerAddress ? { manufacturerAddress: product.manufacturerAddress } : {}),
    ...(product.packerName ? { packerName: product.packerName } : {}),
    ...(product.packerAddress ? { packerAddress: product.packerAddress } : {}),
    countryOfOrigin: product.countryOfOrigin || 'IN',
  };
}

export function visibleComplianceFields(fields: readonly FieldSpec[]): FieldSpec[] {
  return fields.filter((field) => !(PRODUCT_LEVEL_KEYS as readonly string[]).includes(field.key));
}

/** Validates the merged attributes with the contracts zod schema (same check the API runs). */
export function validateCompliance(schema: CategoryComplianceSchemaResponse, values: FormValues) {
  const result = parseComplianceAttributes(schema.complianceSchemaId, values);
  return result.success ? { ok: true as const, data: result.data as FormValues } : { ok: false as const, errors: issuesToFieldErrors(result.error.issues) };
}

/** Category compliance attributes rendered from the JSON Schema the API serves (Plan 02 §4.3). */
export function ComplianceSection({
  product,
  schema,
  editable,
  onSaved,
}: {
  product: ProductDetailDto;
  schema: CategoryComplianceSchemaResponse;
  editable: boolean;
  onSaved: (next: ProductDetailDto) => void;
}) {
  const { api } = useSellerOrg();
  const { notify } = useNotify();
  const save = useAction();
  const fields = useMemo(() => buildComplianceFields(schema.jsonSchema), [schema.jsonSchema]);
  const visible = useMemo(() => visibleComplianceFields(fields), [fields]);
  const [values, setValues] = useState<FormValues>(() => applyConstDefaults(fields, { ...product.complianceAttributes }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const productLevelErrors = Object.keys(errors).filter((key) => (PRODUCT_LEVEL_KEYS as readonly string[]).includes(key.split('.')[0] ?? ''));

  async function onSave() {
    const merged = applyConstDefaults(fields, { ...values, ...productLevelAttributes(product) });
    const checked = validateCompliance(schema, merged);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    const result = await save.run(() => api.catalog.updateProduct(product.id, { complianceAttributes: checked.data }));
    if (result.ok) {
      notify('Compliance details saved.');
      onSaved(result.value);
    } else {
      setErrors(apiFieldErrors(result.error));
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <p className="font-body text-body-md text-muted">
        These details are printed on your batch page as the law requires for this category. Manufacturer and packer details come from the Details tab.
      </p>
      <ComplianceFields fields={visible} values={values} onChange={setValues} errors={errors} disabled={!editable} />
      {productLevelErrors.length ? <Notice tone="warning">Fix the manufacturer or packer details in the Details tab: {productLevelErrors.map((key) => errors[key]).join(' ')}</Notice> : null}
      {Object.keys(errors).length ? <Notice>Some fields need attention.</Notice> : null}
      <Notice error={save.error} />
      {editable ? (
        <div>
          <Button loading={save.pending} onClick={() => void onSave()}>
            Save compliance details
          </Button>
        </div>
      ) : null}
    </div>
  );
}
