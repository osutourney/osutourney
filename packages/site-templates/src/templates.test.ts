import {
  BBX_SITE_ACTIONS,
  BBX_SITE_ACTION_NAMES,
  bbxContextRoots,
  bbxEditionContextSchema,
  bbxEditionViewSchema,
  bbxTournamentContextSchema,
} from '@osutourney/contracts';
import { resources } from '@osutourney/i18n';
import { check, deps } from 'bbxlang';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
import { EDITION_TEMPLATES, SITE_COMPONENTS, TOURNAMENT_TEMPLATES, siteComponents } from './index.js';

type Json = Record<string, unknown>;
const components = siteComponents();

/** Follows `a.b[].c` through a JSON Schema (refs, nullable unions, arrays). */
function hasPath(root: Json, path: string): boolean {
  const defs = (root.$defs ?? {}) as Record<string, Json>;
  const resolve = (node: Json): Json[] => {
    if (typeof node.$ref === 'string') return resolve(defs[node.$ref.split('/').pop()!] ?? {});
    const union = (node.anyOf ?? node.oneOf) as Json[] | undefined;
    if (union) return union.flatMap(resolve);
    return [node];
  };
  let nodes = resolve(root);
  for (const part of path.replace(/\[\]/g, '.[]').split('.').filter(Boolean)) {
    if (part === 'length') return nodes.some((node) => node.type === 'array' || node.type === 'string');
    nodes = nodes.flatMap((node) => {
      if (part === '[]') return node.items ? resolve(node.items as Json) : [];
      const props = node.properties as Record<string, Json> | undefined;
      if (props?.[part]) return resolve(props[part]);
      if (node.additionalProperties && typeof node.additionalProperties === 'object') {
        return resolve(node.additionalProperties as Json);
      }
      return [];
    });
    if (!nodes.length) return false;
  }
  return true;
}

function hasKey(catalog: unknown, path: string): boolean {
  let node: unknown = catalog;
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}

const errorsOf = (source: string) =>
  check(source, { components, actions: BBX_SITE_ACTION_NAMES })
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.file ?? 'template'} ${d.range.start.line}:${d.range.start.column} ${d.code} ${d.message}`);

const editionSchema = z.toJSONSchema(bbxEditionContextSchema, { unrepresentable: 'any' }) as Json;
const tournamentSchema = z.toJSONSchema(bbxTournamentContextSchema, { unrepresentable: 'any' }) as Json;

describe('component library', () => {
  it('has no errors', () => {
    expect(errorsOf('')).toEqual([]);
  });
});

describe.each(bbxEditionViewSchema.options)('edition view %s', (view) => {
  const source = EDITION_TEMPLATES[view];

  it('has no errors', () => {
    expect(errorsOf(source)).toEqual([]);
  });

  it('reads only the roots of its view', () => {
    const allowed = new Set([...bbxContextRoots(view), 't']);
    expect(deps(source).roots.filter((root) => !allowed.has(root))).toEqual([]);
  });

  it('reads only paths of the context', () => {
    const missing = deps(source).values.filter((path) => !path.startsWith('t.') && path !== 't' && !hasPath(editionSchema, path));
    expect(missing).toEqual([]);
  });

  it('calls only site actions, with their fields', () => {
    for (const action of deps(source).actions) {
      const spec = BBX_SITE_ACTIONS.find((item) => item.name === action.name);
      expect(spec, action.name).toBeDefined();
      if (action.type !== 'form' || !spec?.fields) continue;
      for (const field of action.fields) {
        const ok = spec.fields.some((name) => name === field.name || (name.endsWith('<value>') && field.name.startsWith(name.slice(0, -7))));
        expect(ok, `${action.name} ${field.name}`).toBe(true);
      }
    }
  });
});

describe('tournament home', () => {
  it('has no errors and reads only its context', () => {
    const source = TOURNAMENT_TEMPLATES.home;
    expect(errorsOf(source)).toEqual([]);
    const missing = deps(source).values.filter((path) => !path.startsWith('t.') && path !== 't' && !hasPath(tournamentSchema, path));
    expect(missing).toEqual([]);
  });
});

describe('translations', () => {
  const sources = [SITE_COMPONENTS, ...Object.values(EDITION_TEMPLATES), ...Object.values(TOURNAMENT_TEMPLATES)];
  const keys = [...new Set(sources.flatMap((source) => [...source.matchAll(/\bt\.([A-Za-z0-9_.]+)/g)].map((m) => m[1]!)))];

  it.each(['en', 'es'] as const)('every t.* key exists in the %s site catalog', (lng) => {
    expect(keys.filter((key) => !hasKey(resources[lng].site, key))).toEqual([]);
  });
});
