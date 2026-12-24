import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { buildBbxEditionContext, buildBbxTournamentContext, type BbxContextDeps } from './build-bbx-context.js';

/** Every select answers the rows of its table, whatever the filters. */
function fakeDb(tables: Record<string, unknown[]>) {
  const select = () => {
    let rows: unknown[] = [];
    const query: Record<string, unknown> = {
      from: (table: never) => { rows = tables[getTableName(table)] ?? []; return query; },
      then: (ok: (rows: unknown[]) => unknown, fail: (error: unknown) => unknown) => Promise.resolve(rows).then(ok, fail),
    };
    for (const method of ['leftJoin', 'innerJoin', 'where', 'orderBy', 'limit', 'groupBy', 'offset']) query[method] = () => query;
    return query;
  };
  return { select };
}

function deps(language: string | null): BbxContextDeps {
  const tournament = { id: 1, name: 'Cup', settings: { language }, active: true };
  const edition = {
    id: 5, tournament_id: 1, index: 1, name: 'Cup 2026', status: 'active', settings: {}, colors: {}, startsAt: '2026-01-05T18:00:00Z',
  };
  const db = fakeDb({ tournaments: [tournament], editions: [{ ...edition, edition, tournament }] });
  return { dbRead: db, dbWrite: db, mappools: { list: async () => [] }, frontendUrl: 'https://osutourney.test' } as unknown as BbxContextDeps;
}

describe('language of a context', () => {
  it('is the one of the tournament; links keep the locale of the visitor', async () => {
    const edition = await buildBbxEditionContext(deps('en'), 5, { view: 'rules', lng: 'es', page: 1 });
    expect(edition.lng).toBe('en');
    expect(edition.edition.startsAt?.label).toContain('Jan');
    expect(edition.edition.href).toBe('https://osutourney.test/es/tournaments/1/editions/5');
    expect(edition.tournament.href).toBe('https://osutourney.test/es/tournaments/1');

    const hub = await buildBbxTournamentContext(deps('en'), 1, 'es');
    expect(hub.lng).toBe('en');
    expect(hub.tournament.href).toBe('https://osutourney.test/es/tournaments/1');
  });

  it('is the requested one when the tournament chose none', async () => {
    const edition = await buildBbxEditionContext(deps(null), 5, { view: 'rules', lng: 'es', page: 1 });
    expect(edition.lng).toBe('es');
    expect(edition.edition.startsAt?.label).toContain('ene');
  });
});
