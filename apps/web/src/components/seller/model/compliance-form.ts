import { friendlyValidationMessage } from '@/lib/validation-messages';

/**
 * Category compliance form (Plan 02 §4.3): turns the JSON Schema served by
 * `GET /categories/:slug/compliance-schema` into a list of field specs the product editor renders.
 * Supports what the compliance schemas use: nested objects, strings (enum/const/format/pattern),
 * numbers, booleans, string lists, lists of objects and string→number maps, plus local `$ref`s.
 * The server validates again; the zod schema in contracts gives the final client-side check.
 */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonSchema = { [key: string]: unknown };

export type FieldPath = ReadonlyArray<string | number>;

interface BaseField {
  key: string;
  path: FieldPath;
  label: string;
  description?: string | undefined;
  required: boolean;
}

export type FieldSpec =
  | (BaseField & {
      kind: 'text';
      multiline: boolean;
      inputType: 'text' | 'email' | 'url' | 'tel' | 'date';
      minLength?: number | undefined;
      maxLength?: number | undefined;
      pattern?: string | undefined;
    })
  | (BaseField & { kind: 'number'; integer: boolean; min?: number | undefined; max?: number | undefined })
  | (BaseField & { kind: 'boolean' })
  | (BaseField & { kind: 'select'; options: ReadonlyArray<{ value: string; label: string }> })
  | (BaseField & { kind: 'const'; value: Json })
  | (BaseField & {
      kind: 'string-list';
      options?: ReadonlyArray<{ value: string; label: string }> | undefined;
      minItems?: number | undefined;
      maxItems?: number | undefined;
      maxLength?: number | undefined;
    })
  | (BaseField & { kind: 'group'; fields: FieldSpec[] })
  | (BaseField & { kind: 'object-list'; itemFields: FieldSpec[]; minItems?: number | undefined; maxItems?: number | undefined })
  | (BaseField & { kind: 'map'; valueKind: 'number' | 'text'; min?: number | undefined; max?: number | undefined })
  | (BaseField & { kind: 'json' });

const ACRONYMS: Readonly<Record<string, string>> = {
  fssai: 'FSSAI',
  bis: 'BIS',
  kcal: 'kcal',
  mrp: 'MRP',
  gst: 'GST',
  gstin: 'GSTIN',
  hsn: 'HSN',
  id: 'ID',
  url: 'URL',
  e164: '',
  cm: '(cm)',
  mm: '(mm)',
  g: '(g)',
  mg: '(mg)',
  ml: '(ml)',
};

/** `fssaiLicenceNumber` → "FSSAI licence number", `sodiumMg` → "Sodium (mg)". */
export function humaniseKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((word) => word.toLowerCase());
  const mapped = words.map((word) => (word in ACRONYMS ? ACRONYMS[word] ?? word : word)).filter((word) => word !== '');
  const sentence = mapped.join(' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function asSchema(value: unknown): JsonSchema | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonSchema) : null;
}

/** Resolves a local JSON pointer (`#/definitions/x`, `#/$defs/x`, `#/properties/a/properties/b`). */
export function resolveRef(root: JsonSchema, ref: string): JsonSchema | null {
  if (!ref.startsWith('#')) return null;
  const segments = ref
    .slice(1)
    .split('/')
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment).replace(/~1/g, '/').replace(/~0/g, '~'));
  let node: unknown = root;
  for (const segment of segments) {
    const record = asSchema(node);
    if (!record) return null;
    node = record[segment];
  }
  return asSchema(node);
}

function deref(root: JsonSchema, schema: JsonSchema, depth = 0): JsonSchema {
  if (depth > 20) return schema;
  const ref = schema.$ref;
  if (typeof ref === 'string') {
    const target = resolveRef(root, ref);
    if (target) {
      const rest: JsonSchema = { ...schema };
      delete rest.$ref;
      return deref(root, { ...target, ...rest }, depth + 1);
    }
  }
  // zod-to-json-schema wraps optional/nullable as anyOf [X, {type:'null'}] or allOf [X].
  for (const combiner of ['allOf', 'anyOf', 'oneOf'] as const) {
    const parts = schema[combiner];
    if (Array.isArray(parts)) {
      const nonNull = parts.map(asSchema).filter((part): part is JsonSchema => part !== null && part.type !== 'null');
      const consts = nonNull.map((part) => part.const).filter((value) => value !== undefined);
      if (consts.length > 0 && consts.length === nonNull.length) {
        return { type: 'string', enum: consts, description: schema.description, title: schema.title };
      }
      if (nonNull.length === 1 && nonNull[0]) {
        const rest: JsonSchema = { ...schema };
        delete rest[combiner];
        return deref(root, { ...nonNull[0], ...rest }, depth + 1);
      }
    }
  }
  return schema;
}

function schemaType(schema: JsonSchema): string | undefined {
  const type = schema.type;
  if (typeof type === 'string') return type;
  if (Array.isArray(type)) return type.find((t) => t !== 'null') as string | undefined;
  if (schema.properties) return 'object';
  if (schema.enum || schema.const !== undefined) return 'string';
  return undefined;
}

function enumOptions(values: unknown[]): Array<{ value: string; label: string }> {
  return values.filter((v): v is string | number => typeof v === 'string' || typeof v === 'number').map((v) => ({
    value: String(v),
    label: typeof v === 'string' && /^[A-Z0-9_]+$/.test(v) ? humaniseEnumValue(v) : String(v),
  }));
}

function humaniseEnumValue(value: string): string {
  const special: Record<string, string> = {
    VEG: 'Vegetarian (green mark)',
    NON_VEG: 'Non-vegetarian (brown mark)',
    PER_100G: 'Per 100 g',
    PER_100ML: 'Per 100 ml',
  };
  if (special[value]) return special[value];
  const sentence = value.toLowerCase().replace(/_/g, ' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function fieldFor(root: JsonSchema, raw: JsonSchema, key: string, path: FieldPath, required: boolean): FieldSpec {
  const schema = deref(root, raw);
  const label = typeof schema.title === 'string' ? schema.title : humaniseKey(key);
  const description = typeof schema.description === 'string' ? schema.description : undefined;
  const base = { key, path, label, description, required };
  const type = schemaType(schema);

  if (schema.const !== undefined) return { ...base, kind: 'const', value: schema.const as Json };
  if (Array.isArray(schema.enum)) {
    const options = enumOptions(schema.enum);
    if (options.length === 1 && options[0]) return { ...base, kind: 'const', value: schema.enum[0] as Json };
    return { ...base, kind: 'select', options };
  }
  if (type === 'string') {
    const format = schema.format;
    const maxLength = num(schema.maxLength);
    const inputType =
      format === 'email' ? 'email' : format === 'uri' || format === 'url' ? 'url' : format === 'date' ? 'date' : /phone|e164/i.test(key) ? 'tel' : 'text';
    return {
      ...base,
      kind: 'text',
      // Long free text only: an email/url/tel/date keeps its single-line input even with a large maxLength.
      multiline: inputType === 'text' && (maxLength ?? 0) > 200,
      inputType,
      minLength: num(schema.minLength),
      maxLength,
      pattern: typeof schema.pattern === 'string' ? schema.pattern : undefined,
    };
  }
  if (type === 'number' || type === 'integer') {
    return {
      ...base,
      kind: 'number',
      integer: type === 'integer',
      min: num(schema.minimum) ?? num(schema.exclusiveMinimum),
      max: num(schema.maximum) ?? num(schema.exclusiveMaximum),
    };
  }
  if (type === 'boolean') return { ...base, kind: 'boolean' };
  if (type === 'array') {
    const items = asSchema(schema.items);
    const itemSchema = items ? deref(root, items) : null;
    const itemType = itemSchema ? schemaType(itemSchema) : undefined;
    if (itemSchema && itemType === 'string') {
      return {
        ...base,
        kind: 'string-list',
        options: Array.isArray(itemSchema.enum) ? enumOptions(itemSchema.enum) : undefined,
        minItems: num(schema.minItems),
        maxItems: num(schema.maxItems),
        maxLength: num(itemSchema.maxLength),
      };
    }
    if (itemSchema && itemType === 'object') {
      return {
        ...base,
        kind: 'object-list',
        itemFields: objectFields(root, itemSchema, []),
        minItems: num(schema.minItems),
        maxItems: num(schema.maxItems),
      };
    }
    return { ...base, kind: 'json' };
  }
  if (type === 'object') {
    if (schema.properties && typeof schema.properties === 'object') {
      return { ...base, kind: 'group', fields: objectFields(root, schema, path) };
    }
    const additional = asSchema(schema.additionalProperties);
    if (additional) {
      const valueSchema = deref(root, additional);
      const valueType = schemaType(valueSchema);
      return {
        ...base,
        kind: 'map',
        valueKind: valueType === 'number' || valueType === 'integer' ? 'number' : 'text',
        min: num(valueSchema.minimum) ?? num(valueSchema.exclusiveMinimum),
        max: num(valueSchema.maximum),
      };
    }
  }
  return { ...base, kind: 'json' };
}

function objectFields(root: JsonSchema, schema: JsonSchema, path: FieldPath): FieldSpec[] {
  const properties = asSchema(schema.properties) ?? {};
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  return Object.entries(properties).map(([key, value]) =>
    fieldFor(root, asSchema(value) ?? {}, key, [...path, key], required.has(key)),
  );
}

/** Field specs for the root object of a compliance JSON Schema. */
export function buildComplianceFields(jsonSchema: JsonSchema): FieldSpec[] {
  const root = deref(jsonSchema, jsonSchema);
  return objectFields(jsonSchema, root, []);
}

// ---------------------------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------------------------

export type FormValues = { [key: string]: unknown };

export function getIn(values: unknown, path: FieldPath): unknown {
  let node: unknown = values;
  for (const segment of path) {
    if (node === null || node === undefined) return undefined;
    node = (node as Record<string | number, unknown>)[segment];
  }
  return node;
}

/** Immutable set; `undefined` removes the key (so optional fields stay absent, not empty). */
export function setIn(values: unknown, path: FieldPath, value: unknown): unknown {
  if (path.length === 0) return value;
  const [head, ...rest] = path as [string | number, ...Array<string | number>];
  if (typeof head === 'number') {
    const list = Array.isArray(values) ? [...values] : [];
    list[head] = setIn(list[head], rest, value);
    return list;
  }
  const record = values && typeof values === 'object' && !Array.isArray(values) ? { ...(values as Record<string, unknown>) } : {};
  const next = setIn(record[head], rest, value);
  if (next === undefined) delete record[head];
  else record[head] = next;
  return record;
}

/** Fills `const` fields (e.g. the category's fixed return policy) so the payload validates. */
export function applyConstDefaults(fields: readonly FieldSpec[], values: FormValues): FormValues {
  let next: unknown = values;
  const visit = (list: readonly FieldSpec[]) => {
    for (const field of list) {
      if (field.kind === 'const' && getIn(next, field.path) === undefined) next = setIn(next, field.path, field.value);
      if (field.kind === 'group') visit(field.fields);
    }
  };
  visit(fields);
  return next as FormValues;
}

/** Zod issues (`parseComplianceAttributes`) → `{ "nutrition.energyKcal": "…" }`. */
export function issuesToFieldErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || '_root';
    if (!(key in errors)) errors[key] = friendlyValidationMessage(issue.message);
  }
  return errors;
}

export function pathKey(path: FieldPath): string {
  return path.map(String).join('.');
}
