import type { z } from 'zod';

/**
 * Zod to JSON Schema, for consumers that are not written in TypeScript. Covers what the published
 * contracts use and throws on anything else, so a schema never goes out half described.
 */
export type JsonSchema = Record<string, unknown>;

type Def = Record<string, any> & { typeName: string };

const defOf = (schema: z.ZodTypeAny): Def => schema._def as Def;

export function toJsonSchema(schema: z.ZodTypeAny): JsonSchema {
  const def = defOf(schema);
  switch (def.typeName) {
    case 'ZodString':
      return stringSchema(def);
    case 'ZodNumber':
      return numberSchema(def);
    case 'ZodBoolean':
      return { type: 'boolean' };
    case 'ZodDate':
      return { type: 'string', format: 'date-time' };
    case 'ZodNull':
      return { type: 'null' };
    case 'ZodUnknown':
    case 'ZodAny':
      return {};
    case 'ZodLiteral':
      return { const: def.value };
    case 'ZodEnum':
      return { type: 'string', enum: [...def.values] };
    case 'ZodArray':
      return {
        type: 'array',
        items: toJsonSchema(def.type),
        ...(def.minLength ? { minItems: def.minLength.value } : {}),
        ...(def.maxLength ? { maxItems: def.maxLength.value } : {}),
      };
    case 'ZodObject':
      return objectSchema(schema as z.AnyZodObject);
    case 'ZodRecord':
      return { type: 'object', additionalProperties: toJsonSchema(def.valueType) };
    case 'ZodNullable':
      return { anyOf: [toJsonSchema(def.innerType), { type: 'null' }] };
    case 'ZodUnion':
    case 'ZodDiscriminatedUnion':
      return { anyOf: (def.options as z.ZodTypeAny[]).map(toJsonSchema) };
    // These change what the reader does with a value, not what travels.
    case 'ZodOptional':
    case 'ZodDefault':
    case 'ZodCatch':
    case 'ZodReadonly':
      return toJsonSchema(def.innerType);
    case 'ZodEffects':
      return toJsonSchema(def.schema);
    default:
      throw new Error(`No JSON Schema for ${def.typeName}`);
  }
}

function stringSchema(def: Def): JsonSchema {
  const out: JsonSchema = { type: 'string' };
  for (const check of def.checks as Array<{ kind: string; value?: number; regex?: RegExp }>) {
    if (check.kind === 'min') out.minLength = check.value;
    if (check.kind === 'max') out.maxLength = check.value;
    if (check.kind === 'uuid') out.format = 'uuid';
    if (check.kind === 'url') out.format = 'uri';
    if (check.kind === 'email') out.format = 'email';
    if (check.kind === 'datetime') out.format = 'date-time';
    if (check.kind === 'regex') out.pattern = check.regex?.source;
  }
  return out;
}

function numberSchema(def: Def): JsonSchema {
  const out: JsonSchema = { type: 'number' };
  for (const check of def.checks as Array<{ kind: string; value?: number; inclusive?: boolean }>) {
    if (check.kind === 'int') out.type = 'integer';
    if (check.kind === 'min') out[check.inclusive ? 'minimum' : 'exclusiveMinimum'] = check.value;
    if (check.kind === 'max') out[check.inclusive ? 'maximum' : 'exclusiveMaximum'] = check.value;
  }
  return out;
}

/** Extra properties stay allowed: a contract lists what is promised, not all that is sent. */
function objectSchema(schema: z.AnyZodObject): JsonSchema {
  const entries = Object.entries(schema.shape as Record<string, z.ZodTypeAny>);
  const required = entries.filter(([, value]) => !value.isOptional()).map(([key]) => key);
  return {
    type: 'object',
    properties: Object.fromEntries(entries.map(([key, value]) => [key, toJsonSchema(value)])),
    ...(required.length ? { required } : {}),
    ...(schema._def.unknownKeys === 'strict' ? { additionalProperties: false } : {}),
  };
}
