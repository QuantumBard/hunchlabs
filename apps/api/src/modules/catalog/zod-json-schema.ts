import type { ZodTypeAny } from 'zod';

export type JsonSchema = Record<string, unknown>;

interface ZodCheck {
  kind: string;
  value?: unknown;
  inclusive?: boolean;
  regex?: RegExp;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- walks zod v3 internals (`_def`), which are untyped here. */

/**
 * Minimal zod (v3) → JSON Schema (draft 2020-12) conversion for the category compliance forms
 * (Plan 02 §4.3: "JSON Schema rendered from zod"). Covers the constructs the compliance schemas
 * use; cross-field refinements (e.g. "fibre percentages sum to 100") stay server-side and are
 * described in `description` where zod carries one.
 */
export function zodToJsonSchema(schema: ZodTypeAny): JsonSchema {
  return convert(schema);
}

function convert(schema: ZodTypeAny): JsonSchema {
  const def = (schema as any)._def as Record<string, any>;
  const description = (schema as any).description as string | undefined;
  const withDescription = (out: JsonSchema): JsonSchema => (description ? { ...out, description } : out);

  switch (def.typeName as string) {
    case 'ZodString': {
      const out: JsonSchema = { type: 'string' };
      for (const check of (def.checks ?? []) as ZodCheck[]) {
        if (check.kind === 'min') out.minLength = check.value;
        else if (check.kind === 'max') out.maxLength = check.value;
        else if (check.kind === 'length') out.minLength = out.maxLength = check.value;
        else if (check.kind === 'email') out.format = 'email';
        else if (check.kind === 'url') out.format = 'uri';
        else if (check.kind === 'uuid') out.format = 'uuid';
        else if (check.kind === 'datetime') out.format = 'date-time';
        else if (check.kind === 'regex' && check.regex) out.pattern = check.regex.source;
      }
      return withDescription(out);
    }
    case 'ZodNumber': {
      const out: JsonSchema = { type: 'number' };
      for (const check of (def.checks ?? []) as ZodCheck[]) {
        if (check.kind === 'int') out.type = 'integer';
        else if (check.kind === 'min') out[check.inclusive === false ? 'exclusiveMinimum' : 'minimum'] = check.value;
        else if (check.kind === 'max') out[check.inclusive === false ? 'exclusiveMaximum' : 'maximum'] = check.value;
        else if (check.kind === 'multipleOf') out.multipleOf = check.value;
      }
      return withDescription(out);
    }
    case 'ZodBoolean':
      return withDescription({ type: 'boolean' });
    case 'ZodLiteral':
      return withDescription({ const: def.value, type: typeof def.value });
    case 'ZodEnum':
      return withDescription({ type: 'string', enum: [...(def.values as string[])] });
    case 'ZodArray': {
      const out: JsonSchema = { type: 'array', items: convert(def.type) };
      if (def.minLength) out.minItems = def.minLength.value;
      if (def.maxLength) out.maxItems = def.maxLength.value;
      if (def.exactLength) out.minItems = out.maxItems = def.exactLength.value;
      return withDescription(out);
    }
    case 'ZodObject': {
      const shape = (typeof def.shape === 'function' ? def.shape() : def.shape) as Record<string, ZodTypeAny>;
      const properties: Record<string, JsonSchema> = {};
      const required: string[] = [];
      for (const [key, value] of Object.entries(shape)) {
        properties[key] = convert(value);
        if (!isOptional(value)) required.push(key);
      }
      const out: JsonSchema = { type: 'object', properties };
      if (required.length > 0) out.required = required;
      if (def.unknownKeys === 'strict') out.additionalProperties = false;
      return withDescription(out);
    }
    case 'ZodRecord':
      return withDescription({ type: 'object', additionalProperties: convert(def.valueType) });
    case 'ZodUnion':
    case 'ZodDiscriminatedUnion': {
      const options = (Array.isArray(def.options) ? def.options : [...(def.options as Map<unknown, ZodTypeAny>).values()]) as ZodTypeAny[];
      return withDescription({ anyOf: options.map(convert) });
    }
    case 'ZodOptional':
      return withDescription(convert(def.innerType));
    case 'ZodNullable': {
      const inner = convert(def.innerType);
      return withDescription({ anyOf: [inner, { type: 'null' }] });
    }
    case 'ZodDefault':
      return withDescription({ ...convert(def.innerType), default: def.defaultValue() });
    case 'ZodEffects':
      return withDescription(convert(def.schema));
    case 'ZodBranded':
    case 'ZodReadonly':
    case 'ZodCatch':
      return withDescription(convert(def.innerType ?? def.type));
    case 'ZodPipeline':
      return withDescription(convert(def.in));
    case 'ZodLazy':
      return withDescription(convert(def.getter()));
    default:
      return withDescription({});
  }
}

function isOptional(schema: ZodTypeAny): boolean {
  const def = (schema as any)._def as Record<string, any>;
  if (def.typeName === 'ZodOptional' || def.typeName === 'ZodDefault') return true;
  if (def.typeName === 'ZodEffects') return isOptional(def.schema);
  return false;
}

/* eslint-enable @typescript-eslint/no-explicit-any */
