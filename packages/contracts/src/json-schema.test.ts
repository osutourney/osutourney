import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import './index.js';
import { toJsonSchema } from './json-schema.js';
import { publishedContracts } from './published-contracts.js';

describe('toJsonSchema', () => {
  it('keeps extra properties allowed and requires only what is not optional', () => {
    const schema = z.object({
      id: z.coerce.number().int().positive(),
      name: z.string().nullable(),
      note: z.string().optional(),
    });
    expect(toJsonSchema(schema)).toEqual({
      type: 'object',
      properties: {
        id: { type: 'integer', exclusiveMinimum: 0 },
        name: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        note: { type: 'string' },
      },
      required: ['id', 'name'],
    });
  });

  it('refuses what it cannot describe', () => {
    expect(() => toJsonSchema(z.map(z.string(), z.string()))).toThrow('ZodMap');
  });

  it('describes every published schema and only names declared views', () => {
    const { views, messages, endpoints } = publishedContracts();
    for (const schema of [...Object.values(views), ...Object.values(messages)]) {
      expect(() => toJsonSchema(schema)).not.toThrow();
    }
    expect(endpoints.filter((endpoint) => !(endpoint.view in views))).toEqual([]);
  });
});
