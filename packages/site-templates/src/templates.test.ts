import { BBX_SITE_ACTIONS, BBX_SITE_ACTION_NAMES } from '@osutourney/contracts/bbx-actions';
import {
  bbxContextRoots,
  bbxEditionContextSchema,
  bbxEditionViewSchema,
  bbxTournamentContextSchema,
} from '@osutourney/contracts/bbx-context';
import { EDITION_SITE_SECTIONS } from '@osutourney/contracts/edition-modules';
import { APPEAL_MAX_FILES, APPEAL_MAX_FILE_BYTES } from '@osutourney/contracts/screening-appeal';
import { STATUS_LABELS } from '@osutourney/contracts/status-tone';
import { resources, sheetMessages } from '@osutourney/i18n';
import { check, deps } from 'bbxlang';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
import { readFactoryTemplates } from './index.js';

type Json = Record<string, unknown>;
const factory = readFactoryTemplates();
const TOURNAMENT_TEMPLATES = { home: factory['tournament:home'] };
const EDITION_TEMPLATES = Object.fromEntries(
  bbxEditionViewSchema.options.map((view) => [view, factory[`edition:${view}`]]),
) as Record<(typeof bbxEditionViewSchema.options)[number], string>;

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
  check(source, { actions: BBX_SITE_ACTION_NAMES })
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.file ?? 'template'} ${d.range.start.line}:${d.range.start.column} ${d.code} ${d.message}`);

/** What a row of `[standings]` may also have: our rows leave them out. */
const OPTIONAL_ROW_FIELDS = /\.(sub|flag|badge|badge-type)$/;

const editionSchema = z.toJSONSchema(bbxEditionContextSchema, { unrepresentable: 'any' }) as Json;
const tournamentSchema = z.toJSONSchema(bbxTournamentContextSchema, { unrepresentable: 'any' }) as Json;

describe('every sheet', () => {
  it('is made only of official bbxlang tags', () => {
    for (const [name, source] of Object.entries(factory)) expect(source, name).not.toMatch(/\[(component|slot|style)\b|\bclass=/);
  });

  it('has no conditions inside attributes: they would show as text', () => {
    for (const [name, source] of Object.entries(factory)) expect(source, name).not.toMatch(/="[^"\n]*\[(if|each)\b/);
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
    const missing = deps(source).values.filter((path) => !path.startsWith('t.') && path !== 't' && !OPTIONAL_ROW_FIELDS.test(path) && !hasPath(editionSchema, path));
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

describe('header buttons', () => {
  it('never link to the portal home or another section: the navigation has them', () => {
    for (const [view, source] of Object.entries(EDITION_TEMPLATES)) {
      const header = /\[page-header[\s\S]*?\[\/page-header\]/.exec(source)?.[0] ?? '';
      expect(header, view).not.toMatch(/href=\{\{edition\.href\}\}/);
    }
  });
});

describe('translations', () => {
  const sources = [...Object.values(EDITION_TEMPLATES), ...Object.values(TOURNAMENT_TEMPLATES)];
  const keys = [...new Set(sources.flatMap((source) => [...source.matchAll(/\bt\.([A-Za-z0-9_.]+)/g)].map((m) => m[1]!)))];

  it.each(['en', 'es'] as const)('every t.* key exists in the %s site catalog', (lng) => {
    expect(keys.filter((key) => !hasKey(resources[lng].site, key))).toEqual([]);
  });

  it.each(['en', 'es'] as const)('every status has a text in the %s site catalog', (lng) => {
    const statusKeys = Object.entries(STATUS_LABELS)
      .flatMap(([kind, statuses]) => statuses.map((status) => `edition.statuses.${kind}.${status}`));
    expect(statusKeys.filter((key) => !hasKey(resources[lng].site, key))).toEqual([]);
  });

  it('never shows a raw status', () => {
    expect(sources.flatMap((source) => [...source.matchAll(/(?:\]|status=)\{\{(?!t\.)[\w.]+\.(?:status|appealStatus)\}\}/g)].map((m) => m[0]))).toEqual([]);
  });
});

describe.each(['es', 'en'] as const)('texts used by the templates (%s)', (lng) => {
  const site = resources[lng].site as Json;
  const lookup = (path: string) =>
    path.split('.').reduce<unknown>((node, part) => (node as Json | undefined)?.[part], site);

  // Templates print the texts as they are: nothing fills `{placeholders}`.
  it('have no placeholders', () => {
    const sources = [...Object.values(EDITION_TEMPLATES), ...Object.values(TOURNAMENT_TEMPLATES)];
    const keys = new Set(sources.flatMap((source) => [...String(source).matchAll(/\{\{\s*t\.([\w.]+)/g)].map((m) => m[1]!)));
    expect(keys.size).toBeGreaterThan(50);
    expect([...keys].filter((key) => /\{\w+\}/.test(String(lookup(key))))).toEqual([]);
  });

  it('name every section of the nav', () => {
    const missing = EDITION_SITE_SECTIONS.filter(({ labelKey }) => !hasKey(sheetMessages(lng), labelKey));
    expect(missing).toEqual([]);
  });

  it('state the real appeal attachment limits', () => {
    const hint = String(lookup('screening.appealHint'));
    expect(hint).toContain(` ${APPEAL_MAX_FILES} `);
    expect(hint).toContain(` ${APPEAL_MAX_FILE_BYTES / (1024 * 1024)} MB`);
  });
});
