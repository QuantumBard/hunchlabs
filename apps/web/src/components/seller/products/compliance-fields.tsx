'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button, CheckboxField, Input, Select, Textarea } from '@hunchlabs/ui';
import { getIn, pathKey, setIn, type FieldSpec, type FormValues } from '../model/compliance-form';

interface FieldProps {
  field: FieldSpec;
  values: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  /** Prefix for error keys and ids when rendering inside an object-list item. */
  basePath: ReadonlyArray<string | number>;
  disabled: boolean;
}

function fullPath(basePath: ReadonlyArray<string | number>, field: FieldSpec) {
  return [...basePath, ...field.path];
}

function fieldId(path: ReadonlyArray<string | number>) {
  return `cf-${pathKey(path).replace(/[^a-zA-Z0-9-]/g, '-')}`;
}

function StringList({ field, values, onChange, errors, basePath, disabled }: FieldProps & { field: Extract<FieldSpec, { kind: 'string-list' }> }) {
  const path = fullPath(basePath, field);
  const current = (getIn(values, field.path) as string[] | undefined) ?? [];
  const id = fieldId(path);
  if (field.options?.length) {
    return (
      <fieldset className="flex flex-col gap-gutter-xs">
        <legend className="font-label text-label-sm text-cloud">
          {field.label}
          {field.required ? ' *' : ''}
        </legend>
        <div className="flex flex-wrap gap-gutter-sm">
          {field.options.map((option) => (
            <CheckboxField
              key={option.value}
              id={`${id}-${option.value}`}
              label={option.label}
              disabled={disabled}
              checked={current.includes(option.value)}
              onChange={(event) =>
                onChange(
                  setIn(values, field.path, event.target.checked ? [...current, option.value] : current.filter((value) => value !== option.value)),
                )
              }
            />
          ))}
        </div>
        {errors[pathKey(path)] ? <p className="font-label text-label-sm text-accent-red">{errors[pathKey(path)]}</p> : null}
      </fieldset>
    );
  }
  return (
    <Textarea
      id={id}
      label={field.label}
      required={field.required}
      disabled={disabled}
      rows={3}
      value={current.join('\n')}
      hint={`${field.description ? `${field.description} ` : ''}One per line.`}
      error={errors[pathKey(path)] ?? Object.entries(errors).find(([key]) => key.startsWith(`${pathKey(path)}.`))?.[1]}
      onChange={(event) => {
        const lines = event.target.value.split('\n');
        // Keep the trailing empty line while typing; drop blanks on blur via the server/zod check.
        onChange(setIn(values, field.path, lines.length === 1 && lines[0] === '' ? undefined : lines));
      }}
      onBlur={() => {
        const cleaned = current.map((line) => line.trim()).filter(Boolean);
        onChange(setIn(values, field.path, cleaned.length ? cleaned : undefined));
      }}
    />
  );
}

function MapField({ field, values, onChange, errors, basePath, disabled }: FieldProps & { field: Extract<FieldSpec, { kind: 'map' }> }) {
  const path = fullPath(basePath, field);
  const record = (getIn(values, field.path) as Record<string, unknown> | undefined) ?? {};
  const entries = Object.entries(record);
  const setEntries = (next: Array<[string, unknown]>) => onChange(setIn(values, field.path, next.length ? Object.fromEntries(next) : undefined));
  return (
    <fieldset className="flex flex-col gap-gutter-xs">
      <legend className="font-label text-label-sm text-cloud">{field.label}</legend>
      {entries.map(([key, value], index) => (
        <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-gutter-sm">
          <Input
            id={`${fieldId(path)}-k${index}`}
            label="Name"
            disabled={disabled}
            value={key}
            onChange={(event) => setEntries(entries.map((entry, i) => (i === index ? [event.target.value, entry[1]] : entry)))}
          />
          <Input
            id={`${fieldId(path)}-v${index}`}
            label="Value"
            type={field.valueKind === 'number' ? 'number' : 'text'}
            disabled={disabled}
            value={value === undefined || value === null ? '' : String(value)}
            onChange={(event) =>
              setEntries(
                entries.map((entry, i) =>
                  i === index ? [entry[0], field.valueKind === 'number' ? (event.target.value === '' ? undefined : Number(event.target.value)) : event.target.value] : entry,
                ),
              )
            }
          />
          <Button variant="ghost" size="sm" aria-label="Remove" disabled={disabled} onClick={() => setEntries(entries.filter((_, i) => i !== index))}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setEntries([...entries, ['', field.valueKind === 'number' ? 0 : '']])}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add
        </Button>
      </div>
      {errors[pathKey(path)] ? <p className="font-label text-label-sm text-accent-red">{errors[pathKey(path)]}</p> : null}
    </fieldset>
  );
}

function ObjectList({ field, values, onChange, errors, basePath, disabled }: FieldProps & { field: Extract<FieldSpec, { kind: 'object-list' }> }) {
  const path = fullPath(basePath, field);
  const items = (getIn(values, field.path) as FormValues[] | undefined) ?? [];
  const setItems = (next: FormValues[]) => onChange(setIn(values, field.path, next.length ? next : undefined));
  return (
    <fieldset className="flex flex-col gap-gutter-sm">
      <legend className="font-label text-label-sm text-cloud">
        {field.label}
        {field.required ? ' *' : ''}
      </legend>
      {field.description ? <p className="font-body text-body-md text-muted">{field.description}</p> : null}
      {items.map((item, index) => (
        <div key={index} className="flex flex-col gap-gutter-sm rounded-sm border border-slate p-gutter-sm">
          <div className="grid grid-cols-1 gap-gutter-sm md:grid-cols-2">
            {field.itemFields.map((itemField) => (
              <ComplianceField
                key={itemField.key}
                field={itemField}
                values={item}
                onChange={(nextItem) => setItems(items.map((existing, i) => (i === index ? (nextItem as FormValues) : existing)))}
                errors={errors}
                basePath={[...path, index]}
                disabled={disabled}
              />
            ))}
          </div>
          <div>
            <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setItems(items.filter((_, i) => i !== index))}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove row
            </Button>
          </div>
        </div>
      ))}
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled || (field.maxItems !== undefined && items.length >= field.maxItems)}
          onClick={() => setItems([...items, {}])}
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Add row
        </Button>
      </div>
      {errors[pathKey(path)] ? <p className="font-label text-label-sm text-accent-red">{errors[pathKey(path)]}</p> : null}
    </fieldset>
  );
}

/** Renders one field spec from the category compliance schema. */
export function ComplianceField(props: FieldProps) {
  const { field, values, onChange, errors, basePath, disabled } = props;
  const path = fullPath(basePath, field);
  const id = fieldId(path);
  const error = errors[pathKey(path)];
  const raw = getIn(values, field.path);

  switch (field.kind) {
    case 'const':
      return null;
    case 'group':
      return (
        <fieldset className="flex flex-col gap-gutter-sm md:col-span-2">
          <legend className="font-title text-title-md text-cloud">{field.label}</legend>
          {field.description ? <p className="font-body text-body-md text-muted">{field.description}</p> : null}
          <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
            {field.fields.map((child) => (
              <ComplianceField key={child.key} {...props} field={child} />
            ))}
          </div>
        </fieldset>
      );
    case 'text': {
      const value = typeof raw === 'string' ? raw : '';
      const set = (next: string) => onChange(setIn(values, field.path, next === '' ? undefined : next));
      return field.multiline ? (
        <div className="md:col-span-2">
          <Textarea id={id} label={field.label} required={field.required} disabled={disabled} rows={3} value={value} hint={field.description} error={error} maxLength={field.maxLength} onChange={(e) => set(e.target.value)} />
        </div>
      ) : (
        <Input id={id} type={field.inputType} label={field.label} required={field.required} disabled={disabled} value={value} hint={field.description} error={error} maxLength={field.maxLength} onChange={(e) => set(e.target.value)} />
      );
    }
    case 'number':
      return (
        <Input
          id={id}
          type="number"
          inputMode={field.integer ? 'numeric' : 'decimal'}
          step={field.integer ? 1 : 'any'}
          min={field.min}
          max={field.max}
          label={field.label}
          required={field.required}
          disabled={disabled}
          value={typeof raw === 'number' ? String(raw) : ''}
          hint={field.description}
          error={error}
          onChange={(e) => onChange(setIn(values, field.path, e.target.value === '' ? undefined : Number(e.target.value)))}
        />
      );
    case 'boolean':
      return (
        <CheckboxField id={id} label={field.label} disabled={disabled} checked={raw === true} onChange={(e) => onChange(setIn(values, field.path, e.target.checked))} />
      );
    case 'select':
      return (
        <Select id={id} label={field.label} required={field.required} disabled={disabled} value={typeof raw === 'string' ? raw : ''} hint={field.description} error={error} onChange={(e) => onChange(setIn(values, field.path, e.target.value || undefined))}>
          <option value="">Choose…</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      );
    case 'string-list':
      return (
        <div className="md:col-span-2">
          <StringList {...props} field={field} />
        </div>
      );
    case 'map':
      return (
        <div className="md:col-span-2">
          <MapField {...props} field={field} />
        </div>
      );
    case 'object-list':
      return (
        <div className="md:col-span-2">
          <ObjectList {...props} field={field} />
        </div>
      );
    case 'json':
      return (
        <div className="md:col-span-2">
          <Textarea
            id={id}
            label={`${field.label} (JSON)`}
            disabled={disabled}
            rows={4}
            defaultValue={raw === undefined ? '' : JSON.stringify(raw, null, 2)}
            error={error}
            onBlur={(e) => {
              try {
                onChange(setIn(values, field.path, e.target.value.trim() ? JSON.parse(e.target.value) : undefined));
              } catch {
                // Leave the value unchanged; the schema check reports it on save.
              }
            }}
          />
        </div>
      );
  }
}

/** The whole compliance form: a grid of fields from `buildComplianceFields`. */
export function ComplianceFields({
  fields,
  values,
  onChange,
  errors,
  disabled = false,
}: {
  fields: readonly FieldSpec[];
  values: FormValues;
  onChange: (next: FormValues) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
      {fields.map((field) => (
        <ComplianceField key={field.key} field={field} values={values} onChange={(next) => onChange(next as FormValues)} errors={errors} basePath={[]} disabled={disabled} />
      ))}
    </div>
  );
}
