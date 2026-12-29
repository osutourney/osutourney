import {
  BBX_EDITION_VIEWS,
  bbxEditionContextQuerySchema,
  bbxFiltersSchema,
} from '@osutourney/contracts/bbx-context';
import { describe, expect, it } from 'vitest';
import { buildFilters, filterRows, paginate, phaseOf, sortByProximity } from './bbx-lists.js';

const now = new Date('2026-12-22T12:00:00Z');
const row = (id: number, phase: 'live' | 'upcoming' | 'finished', at: string | null, extra: object = {}) =>
  ({ id, isLive: phase === 'live', isFinished: phase === 'finished', at, roundId: null as number | null, divisionId: null as number | null, ...extra });

describe('sortByProximity', () => {
  it('puts live first, then the closest upcoming, and the latest finished last', () => {
    const rows = [
      row(1, 'finished', '2026-12-01T00:00:00Z'),
      row(2, 'finished', '2026-12-20T00:00:00Z'),
      row(3, 'upcoming', '2026-12-30T00:00:00Z'),
      row(4, 'upcoming', null),
      row(5, 'upcoming', '2026-12-10T00:00:00Z'),
      row(6, 'upcoming', '2026-12-23T00:00:00Z'),
      row(7, 'live', '2026-12-22T11:00:00Z'),
      row(8, 'upcoming', '2026-12-22T10:00:00Z'),
      row(9, 'finished', null),
    ];
    expect(sortByProximity(rows, (r) => r.at, now).map((r) => r.id)).toEqual([7, 8, 6, 3, 4, 5, 2, 1, 9]);
  });

  it('keeps the original order of ties, live rows without date included', () => {
    const rows = [row(3, 'live', null), row(1, 'live', null), row(2, 'live', null)];
    expect(sortByProximity(rows, (r) => r.at, now).map((r) => r.id)).toEqual([3, 1, 2]);
  });
});

describe('filters', () => {
  const rows = [
    row(1, 'live', null, { roundId: 5, divisionId: 1 }),
    row(2, 'upcoming', null, { roundId: 5, divisionId: 2 }),
    row(3, 'finished', null, { roundId: 6, divisionId: 1 }),
  ];
  const ids = (query: Parameters<typeof filterRows>[1]) => filterRows(rows, query).map((r) => r.id);

  it('combines status, round and division', () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(rows.map(phaseOf)).toEqual(['live', 'upcoming', 'finished']);
    expect(ids({ status: 'upcoming' })).toEqual([2]);
    expect(ids({ division: 1 })).toEqual([1, 3]);
    expect(ids({ round: 5, division: 1 })).toEqual([1]);
    expect(ids({ round: 99 })).toEqual([]);
  });

  it('offers only what the view takes and there is to choose', () => {
    const division = (id: number, name: string) => ({ id, name, slug: null, color: null });
    const rounds = [{ id: 5, name: 'QF', divisionId: 1 }, { id: 6, name: 'QF', divisionId: 2 }];
    const all = bbxFiltersSchema.parse(buildFilters(
      BBX_EDITION_VIEWS.matches.params!, { status: 'live', round: 6 }, 'https://x.test/matches',
      { rounds, divisions: [division(1, 'A'), division(2, 'B')] },
    ));
    expect(all).toMatchObject({ active: true, clearHref: 'https://x.test/matches', status: { value: 'live' }, round: { value: '6' }, division: { value: '' }, limit: { value: '20' } });
    expect(all.round!.options.map((o) => o.label)).toEqual(['QF · A', 'QF · B']);
    const single = buildFilters(BBX_EDITION_VIEWS.teams.params!, { limit: 50 }, '/teams', { rounds, divisions: [division(1, 'A')] });
    expect(single).toMatchObject({ active: false, status: null, round: null, division: null, limit: { value: '50' } });
  });

  it('filters players by tier when the edition has them', () => {
    const players = [{ id: 1, tier: 'T1' }, { id: 2, tier: 'T3' }, { id: 3, tier: null }];
    expect(filterRows(players, { tier: 'T3' }).map((player) => player.id)).toEqual([2]);
    const filters = (tiers: string[]) => bbxFiltersSchema.parse(
      buildFilters(BBX_EDITION_VIEWS.free_agents.params!, { tier: 'T3' }, '/fa', { rounds: [], divisions: [], tiers }),
    );
    expect(filters(['T1', 'T3'])).toMatchObject({ active: true, tier: { value: 'T3', options: [{ label: 'T1' }, { label: 'T3' }] } });
    expect(filters([]).tier).toBeNull();
  });

  it('ignores filter values that do not exist', () => {
    expect(bbxEditionContextQuerySchema.parse({ view: 'matches', status: 'nope', round: 'x', division: '-1', limit: '9999' }))
      .toMatchObject({ status: undefined, round: undefined, division: undefined, limit: undefined });
  });
});

describe('paginate', () => {
  it('keeps filters and page size in its links', () => {
    const items = Array.from({ length: 120 }, (_, i) => i);
    const { items: page, pagination } = paginate(items, 2, '/m', { q: 'red z', status: 'live', round: undefined, limit: 50 }, 50);
    expect(page).toHaveLength(50);
    expect(pagination).toMatchObject({
      pages: 3,
      limit: 50,
      prevHref: '/m?q=red%20z&status=live&limit=50',
      nextHref: '/m?page=3&q=red%20z&status=live&limit=50',
      pageHref: '/m?page={page}&q=red%20z&status=live&limit=50',
    });
  });
});
