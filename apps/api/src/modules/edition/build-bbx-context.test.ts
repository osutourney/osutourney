import {
  BBX_EDITION_VIEWS,
  BBX_PAGE_SIZE,
  bbxBracketSchema,
  bbxFormatSchema,
  bbxGroupRowSchema,
  bbxHighlightsSchema,
  bbxRegistrationSchema,
  bbxScreeningSchema,
  bbxStandingsGroupSchema,
  bbxContextRoots,
  bbxEditionContextJsonSchema,
  bbxEditionContextQuerySchema,
  bbxEditionViewSchema,
} from '@osutourney/contracts/bbx-context';
import {
  bbxBeatmapSchema,
  bbxMatchDetailSchema,
  bbxStaffGroupSchema,
  bbxLobbySchema,
  bbxMappoolSchema,
  bbxMatchSchema,
  bbxPlayerSchema,
  bbxRoundSchema,
  bbxStaffSchema,
  bbxTeamSchema,
} from '@osutourney/contracts/bbx-context-entities';
import { buildFormatPreset } from '@osutourney/rules/format-presets';
import { editionViewKeySchema } from '@osutourney/contracts/site-pages';
import { sheetMessages } from '@osutourney/i18n';
import { buildGroupTable } from '@osutourney/competition';
import { describe, expect, it } from 'vitest';
import {
  buildRegistration,
  bundleSourcesFor,
  mapGroupRows,
  bracketSides, groupZones, mapBrackets,
  mapGames,
  mapHighlights,
  mapRundown,
  mapScreening,
  statusBlock,
  mapStaffGroups,
  mapStandings,
  matchesSearch,
  contextTimeZone,
  editionBaseUrl,
  flagUrl,
  formatMods,
  formatRank,
  formatWhen,
  mapBeatmap,
  mapLobby,
  mapMappool,
  mapMatch,
  mapPlayer,
  mapRound,
  mapStaff,
  mapEditionCard,
  mapFormat,
  mapStatsPlayers,
  mapTeam,
  mapTeamWithPlayers,
  sortStaff,
  type BbxMapContext,
} from './build-bbx-context.js';
import { groupMatches, paginate } from './bbx-lists.js';

const base = editionBaseUrl('https://osutourney.test/', 'es', 1, 2);
const ctx: BbxMapContext = {
  lng: 'es',
  base,
  teams: new Map([
    [10, { id: 10, name: 'Red', logoUrl: 'https://cdn.test/r.png' }],
    [11, { id: 11, name: 'Blue', logoUrl: null }],
  ]),
  rounds: new Map([[5, { id: 5, name: 'Quarterfinals' }]]),
};

describe('formatting', () => {
  it('formats dates in the locale, in UTC', () => {
    expect(formatWhen('2026-12-21T18:00:00Z', 'en')).toMatchObject({ at: '2026-12-21T18:00:00.000Z', label: expect.stringMatching(/Dec 21, 2026.*6:00.*PM UTC/) });
    expect(formatWhen('2026-12-21T18:00:00Z', 'es')?.label).toMatch(/21 dic 2026.*18:00 UTC/);
    expect(formatWhen(null, 'es')).toBeNull();
    expect(formatWhen('not a date', 'es')).toBeNull();
  });

  it('adds the day and time of the tournament time zone', () => {
    expect(formatWhen('2026-12-22T03:00:00Z', 'es', 'America/Mexico_City')).toMatchObject({
      dayLabel: 'lunes, 21 de diciembre de 2026',
      timeLabel: '21:00',
      zonedLabel: expect.stringMatching(/21 dic 2026.*21:00.*GMT-6/),
    });
    expect(contextTimeZone({ timezone: 'America/Lima' }, { timezone: 'Asia/Tokyo' })).toBe('America/Lima');
    expect(contextTimeZone({}, { timezone: 'Asia/Tokyo' })).toBe('Asia/Tokyo');
    expect(contextTimeZone(null, { timezone: 'Mars/Olympus' })).toBe('UTC');
  });

  it('formats ranks, mods and flags', () => {
    expect(formatRank(12345, 'en')).toBe('#12,345');
    expect(formatRank(null, 'en')).toBeNull();
    expect(formatMods(['hd', 'hr'])).toBe('HD+HR');
    expect(formatMods([])).toBe('NM');
    expect(flagUrl('MX')).toBe('https://flagcdn.com/h40/mx.png');
    expect(flagUrl('x')).toBeNull();
  });

  it('builds absolute edition URLs without double slashes', () => {
    expect(base).toBe('https://osutourney.test/es/tournaments/1/editions/2');
  });
});

describe('statuses', () => {
  it('names the catalog text of a status, or carries it when there is none', () => {
    expect(statusBlock('match', 'in_progress')).toEqual({
      status: 'in_progress', statusTone: 'success', statusLabelKey: 'edition.statuses.match.ongoing', statusLabel: null,
    });
    expect(statusBlock('match', 'under_review')).toMatchObject({ statusLabelKey: null, statusLabel: expect.stringMatching(/under review/i) });
  });

  it('has no best-of label when no best-of is configured', () => {
    expect(mapRound({ id: 5, name: 'Quarterfinals', index: 0 }, { ...ctx, editionSettings: {} }).bestOfLabel).toBeNull();
  });
});

describe('query of a context', () => {
  const parse = (query: Record<string, string>) => bbxEditionContextQuerySchema.parse({ view: 'matches', ...query });

  it('ignores values that do not parse, so an old or edited link still opens', () => {
    expect(parse({ page: 'abc', bracket: 'x', a: '-1', b: '1.5', id: 'zz', preview: '2', limit: '9999', status: 'foo' }))
      .toEqual({ view: 'matches', lng: 'es', page: 1 });
    expect(parse({ page: '0' }).page).toBe(1);
    expect(parse({ q: `  ${'x'.repeat(80)}` }).q).toHaveLength(64);
  });

  it('rejects an unknown view or language', () => {
    expect(bbxEditionContextQuerySchema.safeParse({ view: 'nope' }).success).toBe(false);
    expect(bbxEditionContextQuerySchema.safeParse({ view: 'home', lng: 'fr' }).success).toBe(false);
  });
});

describe('mappers match the contract', () => {
  it('maps a finished match with scores, winner and round name', () => {
    const match = mapMatch({
      id: 7, round_id: 5, home_team_id: 10, away_team_id: 11, winner_team_id: 10,
      status: 'completed', bestOf: 9, scheduledAt: new Date('2026-12-21T18:00:00Z'),
      result: { home_score: 5, away_score: 3 },
    }, ctx);
    expect(bbxMatchSchema.parse(match)).toBeTruthy();
    expect(match).toMatchObject({
      roundName: 'Quarterfinals',
      isFinished: true,
      isLive: false,
      scoreLabel: '5 - 3',
      href: `${base}/matches/7`,
      home: { name: 'Red', score: 5, isWinner: true, href: `${base}/teams/10` },
      away: { name: 'Blue', score: 3, isWinner: false },
    });
  });

  it('maps an unscheduled match without teams', () => {
    const match = mapMatch({ id: 8, status: 'in_progress' }, ctx);
    expect(bbxMatchSchema.parse(match)).toBeTruthy();
    expect(match).toMatchObject({ home: null, away: null, isLive: true, scoreLabel: 'vs', scheduledAt: null });
  });

  it('offers a reminder only for matches still to be played', () => {
    const canRemind = (status: string) => mapMatch({ id: 8, status }, ctx).canRemind;
    expect(['scheduled', 'live', 'completed', 'cancelled'].map(canRemind)).toEqual([true, true, false, false]);
  });

  it('maps rounds, teams, players, staff, mappools and lobbies', () => {
    expect(bbxRoundSchema.parse(mapRound({ id: 5, name: 'QF', index: 3, startsAt: '2026-12-01T00:00:00Z' }, ctx))).toBeTruthy();
    const team = mapTeam({ id: 10, name: 'Red', averageRank: 12345.4, countries: ['MX', 1], captainUsername: 'cap' }, ctx);
    expect(bbxTeamSchema.parse(team)).toMatchObject({ averageRankLabel: '#12.345', countries: ['MX'], captain: { username: 'cap' } });
    const player = mapPlayer({ id: 3, username: 'ana', osuId: '42', countryCode: 'ES', rank: 900, team_id: 11 }, ctx);
    expect(bbxPlayerSchema.parse(player)).toMatchObject({
      osuUrl: 'https://osu.ppy.sh/users/42',
      flagUrl: 'https://flagcdn.com/h40/es.png',
      team: { id: 11, name: 'Blue' },
      href: `${base}/players/3`,
    });
    expect(bbxStaffSchema.parse(mapStaff({ id: 1, username: 'host', roles: ['host'] }))).toBeTruthy();
    const pool = mapMappool({
      id: 4, name: 'QF pool', round_id: 5,
      beatmaps: [{ id: 1, slot: 'HD1', osuBeatmapId: 99, mods: ['HD'], starRating: 6.418, metadata: { coverUrl: 'https://c.test/x.jpg' } }],
    }, ctx);
    expect(bbxMappoolSchema.parse(pool)).toMatchObject({ roundName: 'Quarterfinals', beatmaps: [{ starLabel: '6.42★', modsLabel: 'HD', osuUrl: 'https://osu.ppy.sh/b/99' }] });
    expect(bbxBeatmapSchema.parse(mapBeatmap({ id: 2 }))).toMatchObject({ slot: '', modsLabel: 'NM', osuUrl: null });
    expect(bbxLobbySchema.parse(mapLobby({ id: 6, name: 'Lobby A', status: 'live' }, ctx))).toMatchObject({ isLive: true, href: `${base}/lobbies#lobby-6` });
  });
});

describe('paginate', () => {
  const items = Array.from({ length: BBX_PAGE_SIZE * 2 + 1 }, (_, i) => i);
  it('cuts pages and links to the public route', () => {
    const first = paginate(items, 1, `${base}/teams`);
    expect(first.items).toHaveLength(BBX_PAGE_SIZE);
    expect(first.pagination).toMatchObject({ page: 1, pages: 3, total: items.length, prevHref: null, nextHref: `${base}/teams?page=2` });
    const second = paginate(items, 2, `${base}/teams`);
    expect(second.pagination.prevHref).toBe(`${base}/teams`);
    const clamped = paginate(items, 99, `${base}/teams`);
    expect(clamped.pagination).toMatchObject({ page: 3, nextHref: null });
    expect(clamped.items).toEqual([items.length - 1]);
    expect(paginate([], 1, base).pagination).toMatchObject({ page: 1, pages: 1, total: 0, pageHref: `${base}?page={page}` });
    expect(paginate(items, 2, `${base}/teams`, { q: 'red z' }).pagination).toMatchObject({
      prevHref: `${base}/teams?q=red%20z`,
      nextHref: `${base}/teams?page=3&q=red%20z`,
      pageHref: `${base}/teams?page={page}&q=red%20z`,
    });
  });
});

describe('manifest', () => {
  it('covers every overridable site view', () => {
    expect([...bbxEditionViewSchema.options].sort()).toEqual([...editionViewKeySchema.options].sort());
    expect(Object.keys(BBX_EDITION_VIEWS).sort()).toEqual([...editionViewKeySchema.options].sort());
  });

  it('paginates only sources the view loads and roots stay inside the schema', () => {
    const properties = Object.keys((bbxEditionContextJsonSchema() as { properties: Record<string, unknown> }).properties);
    for (const view of bbxEditionViewSchema.options) {
      const manifest = BBX_EDITION_VIEWS[view];
      if (manifest.paginated) expect(manifest.sources).toContain(manifest.paginated);
      if (manifest.entity) expect(manifest.sources).toContain(manifest.entity);
      for (const root of bbxContextRoots(view)) expect(properties).toContain(root);
    }
  });

  it('asks the site bundle only for what the sources need', () => {
    expect(bundleSourcesFor([])).toEqual([]);
    expect(bundleSourcesFor(['match']).sort()).toEqual(['matches', 'rounds', 'teams']);
    expect(bundleSourcesFor(['players'])).toEqual(['teams']);
    expect(bundleSourcesFor(['lobbies']).sort()).toEqual(['lobbies', 'rounds']);
    expect(bundleSourcesFor(['mappool']).sort()).toEqual(['mappools', 'rounds']);
  });
});

describe('format', () => {
  const preset = buildFormatPreset('draft', 8);
  const edition = {
    teamSize: 4, teamRoster: 8, minRank: 1000, maxRank: null, countries: ['MX', 'US'],
    settings: { match_rules: { format: 'team_match', draft: { bestOf: 9, bansPerTeam: 2, protectsPerTeam: 0, banOrder: 'abba' } } },
  };
  const rounds = [
    { id: 2, index: 1, division_id: 7, name: 'Finals', settings: { code: 'f', format: 'team_match', draft: { bestOf: 13 } } },
    { id: 1, index: 0, division_id: 7, name: 'Qualifiers', settings: { code: 'qualifiers', format: 'qualifier' } },
    { id: 9, index: 0, division_id: 8, name: 'Other', settings: {} },
  ];
  const ctx: BbxMapContext = {
    lng: 'en', base: 'https://site/en', teams: new Map(), rounds: new Map(rounds.map((round) => [round.id, round])), editionSettings: edition.settings,
  };

  it('explains the path, the rounds and who can play', () => {
    const format = bbxFormatSchema.parse(mapFormat(edition, [{ id: 7, name: 'Main', settings: preset.division }], rounds, ctx));
    expect(format.divisions).toHaveLength(1);
    expect(format.divisions[0]).toMatchObject({ name: null, steps: [{ kind: 'direct' }, { kind: 'groups' }, { kind: 'bracket' }] });
    expect(format.divisions[0]!.rounds).toMatchObject([
      { name: 'Qualifiers', bestOfValue: null, bansLabel: null },
      { name: 'Finals', bestOfValue: '13', bansLabel: '2', protectsLabel: '0' },
    ]);
    const names = (lines: Array<{ labelKey: string }>) => lines.map((line) => line.labelKey.split('.').pop());
    expect(names(format.requirements)).toEqual(['teams', 'rank', 'countries']);
    expect(names(format.match)).toEqual(['bansAbba']);
  });

  const suiji = buildFormatPreset('suiji');
  const suijiEdition = {
    ...suiji.edition,
    maxRank: 1000,
    settings: {
      rosterRules: { ...suiji.rosterRules, bws: { badgesSince: '2023-01-01' } },
      match_rules: { rollOutcome: 'higher_seed_chooses', draft: { ...suiji.rules, blindProtects: true } },
      fmRules: { minMods: 3 },
    },
  };

  it('explains tiers, BWS and the special rules of the match', () => {
    const { requirements, match } = mapFormat(suijiEdition, [], [], ctx);
    const prefix = 'edition.formatGuide.';
    expect(requirements.map((line) => line.labelKey.replace(`${prefix}requirements.`, ''))).toEqual(
      ['teamsExact', 'composition', 'tier.rank', 'tier.rank', 'tier.rank', 'rankBws', 'bwsSince'],
    );
    expect(requirements[1]!.labelVars).toEqual({ tiers: '1×T1, 2×T2, 3×T3' });
    expect(requirements.slice(2, 5).map((line) => line.labelVars.range)).toEqual(['≤ #9,999', '#10,000 – #49,999', '#50,000+']);
    expect(match.map((line) => line.labelKey.replace(`${prefix}match.`, ''))).toEqual(
      ['bansAbba', 'tierBan', 'protects', 'blindProtects', 'higherSeed', 'lineupTiers', 'fmMinMods'],
    );
  });

  it('every sentence has a text and all its values', () => {
    const format = mapFormat(edition, [{ id: 7, name: 'Main', settings: preset.division }], rounds, ctx);
    const special = mapFormat(suijiEdition, [], [], ctx);
    const lines = [
      ...format.requirements, ...format.match, ...format.divisions[0]!.steps.flatMap((step) => step.lines),
      ...special.requirements, ...special.match,
    ];
    for (const { labelKey, labelVars } of lines) {
      const text = labelKey.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], sheetMessages('es'));
      expect(typeof text, labelKey).toBe('string');
      for (const [, name] of String(text).matchAll(/\{(\w+)\}/g)) expect(labelVars, labelKey).toHaveProperty(name!);
    }
  });
});

describe('competition blocks', () => {
  const node = (id: number, next: number | null, home: number | null, away: number | null, winner: number | null) => ({
    id, index: id, bracket_id: 1, round_id: 5, next_node_id: next, loser_next_node_id: null,
    state: { home_team_id: home, away_team_id: away, winner_team_id: winner }, status: winner ? 'completed' : 'pending',
  });

  it('maps the ladder board to standings rows', () => {
    const groups = mapStandings({ divisions: [
      { id: 1, name: 'A', code: 'a', color: '#f00', teams: [{ id: 10, name: 'Red', logo_url: null, position: 1, points: 6 }] },
      { id: 2, name: 'B', teams: [] },
    ] }, ctx, false);
    expect(groups).toHaveLength(1);
    expect(bbxStandingsGroupSchema.parse(groups[0])).toMatchObject({ rows: [{ rank: 1, name: 'Red', image: 'https://cdn.test/r.png', points: 6, href: `${base}/teams/10` }] });
  });

  const table = buildGroupTable({
    bracketId: 2, name: 'Group A', pool: 0, teamIds: [10, 11],
    matches: [{ home: 10, away: 11, winner: 11, homeMaps: 3, awayMaps: 5 }],
    config: { pools: [{ name: '', groups: 1, size: 2, places: ['winners'] }], draw: 'snake', tiebreakers: ['map_diff'] },
    double: false,
  });

  it('maps group tables with maps and destination', () => {
    const rows = mapGroupRows(table, ctx);
    expect(rows.map((row) => bbxGroupRowSchema.parse(row))).toMatchObject([
      { id: 11, rank: 1, wins: 1, losses: 0, played: 1, maps: '5-3', mapDiff: '+2', destination: 'winners' },
      { id: 10, rank: 2, wins: 0, losses: 1, maps: '3-5', mapDiff: '-2', destination: null },
    ]);
    expect(mapGroupRows(undefined, ctx)).toEqual([]);
  });

  it('opens the bracket before the groups and lays groups out by matchday', () => {
    const matchday = (id: number, day: number) => {
      const base = node(id, null, 10, 11, null);
      return { ...base, bracket_id: 2, state: { ...base.state, side: 'group', matchday: day } };
    };
    const bundle = {
      brackets: [{ id: 2, name: 'Group A', type: 'group' }, { id: 5, name: 'Main bracket', type: 'double_elim' }],
      nodesByBracketId: { 2: [matchday(1, 1), matchday(2, 1), matchday(3, 2)], 5: [] },
      groupTables: [table],
    };
    expect(mapBrackets(bundle, ctx, base).bracket?.id).toBe(5);
    const groups = mapBrackets(bundle, ctx, base, 2);
    expect(groups.bracket?.rounds.map((round) => round.nodes.length)).toEqual([2, 1]);
    expect(groups.bracket?.groupStandings).toHaveLength(2);
    expect(groups.groups[0]!.rows[0]).toMatchObject({ id: 11 });
  });

  it('tells the parts of a double elimination apart', () => {
    const edge = (id: number, next: number | null, loser: number | null) => ({
      id: String(id), next_node_id: next === null ? null : String(next), loser_next_node_id: loser === null ? null : String(loser),
    });
    const sides = bracketSides([
      edge(1, 3, 4), edge(2, 3, 4), edge(3, 6, 5), // winners: two semifinals and their final
      edge(4, 5, null), edge(5, 6, null), // losers
      edge(6, null, null), // grand final
    ] as never);
    expect(Object.fromEntries(sides)).toEqual({ 1: 'upper', 2: 'upper', 3: 'upper', 4: 'lower', 5: 'lower', 6: 'final' });
    expect([...bracketSides([edge(1, 3, null), edge(2, 3, null), edge(3, null, null)] as never).values()]).toEqual(['upper', 'upper', 'upper']);
  });

  it('joins the places of a group with the same destination', () => {
    expect(groupZones([
      { rank: 1, destination: 'winners' }, { rank: 2, destination: 'winners' }, { rank: 3, destination: 'losers' }, { rank: 4, destination: null },
    ]).map(({ value, labelKey }) => [value, labelKey])).toEqual([['1-2', 'edition.groupToWinners'], ['3-3', 'edition.groupToLosers']]);
  });

  it('lays out the selected bracket in columns with match links', () => {
    const out = mapBrackets({
      brackets: [{ id: 1, name: 'Main', division_id: 3 }, { id: 2, name: 'Group stage', division_id: 3 }],
      nodesByBracketId: { 1: [node(1, 3, 10, 11, 10), node(2, 3, null, null, null), node(3, null, 10, null, null)], 2: [] },
      matches: [{ id: 70, bracket_node_id: 1, status: 'completed', home_team_id: 10, away_team_id: 11, winner_team_id: 10, result: { home_score: 5, away_score: 2 } }],
    }, ctx, `${base}/brackets`);
    expect(out.brackets.map((b) => [b.id, b.active, b.isGroups])).toEqual([[1, true, false], [2, false, true]]);
    expect(out.brackets[1]!.href).toBe(`${base}/brackets?bracket=2`);
    const bracket = bbxBracketSchema.parse(out.bracket);
    expect(bracket.rounds).toHaveLength(2);
    expect(bracket.rounds[0]!.nodes[0]).toMatchObject({ a: 'Red', b: 'Blue', aScore: '5', bScore: '2', winner: 'a', href: `${base}/matches/70` });
    expect(bracket.rounds[0]!.nodes[1]).toMatchObject({ a: null, b: null, href: null, winner: null });
    expect(out.groups).toEqual([{ id: 2, name: 'Group stage', rows: [], zones: [] }]);
    expect(mapBrackets({ brackets: [] }, ctx, base).bracket).toBeNull();
  });

  it('splits highlights into live, upcoming and recent', () => {
    const m = (id: number, status: string, at: string) =>
      mapMatch({ id, status, scheduledAt: at, home_team_id: 10, away_team_id: 11 }, ctx);
    const out = bbxHighlightsSchema.parse(mapHighlights([
      m(1, 'completed', '2026-12-01T00:00:00Z'), m(2, 'completed', '2026-12-02T00:00:00Z'),
      m(3, 'in_progress', '2026-12-03T00:00:00Z'), m(4, 'scheduled', '2026-12-05T00:00:00Z'), m(5, 'scheduled', '2026-12-04T00:00:00Z'),
    ], new Date('2026-12-03T01:00:00Z')));
    expect(out.live.map((x) => x.id)).toEqual([3]);
    expect(out.upcoming.map((x) => x.id)).toEqual([5, 4]);
    expect(out.recent.map((x) => x.id)).toEqual([2, 1]);
  });

  it('derives the status of a round from its dates and the edition', () => {
    const active = { ...ctx, editionStatus: 'active', now: new Date('2026-12-10T00:00:00Z') };
    const status = (row: Record<string, unknown>) => {
      const round = bbxRoundSchema.parse(mapRound({ id: 5, name: 'QF', ...row }, active));
      return [round.status, round.isLive, round.isFinished];
    };
    expect(status({ startsAt: '2026-12-09T00:00:00Z', endsAt: '2026-12-11T00:00:00Z' })).toEqual(['ongoing', true, false]);
    expect(status({ startsAt: '2026-12-12T00:00:00Z' })).toEqual(['scheduled', false, false]);
    expect(status({ startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-02T00:00:00Z' })).toEqual(['finished', false, true]);
  });

  it('takes the division of a match, lobby or player from its round or team when it has none', () => {
    const withDivisions = {
      ...ctx,
      rounds: new Map([[5, { id: 5, name: 'QF', division_id: 3 }]]),
      teams: new Map([[10, { id: 10, name: 'Red', division_id: 4 }]]),
    };
    expect(mapMatch({ id: 1, round_id: 5 }, withDivisions).divisionId).toBe(3);
    expect(mapLobby({ id: 1, round_id: 5, division_id: 9 }, withDivisions).divisionId).toBe(9);
    expect(mapPlayer({ id: 1, team_id: 10 }, withDivisions).divisionId).toBe(4);
    expect(mapPlayer({ id: 1 }, withDivisions).divisionId).toBeNull();
  });

  it('sorts staff by their first role', () => {
    const staff = [
      mapStaff({ id: 1, username: 'x', roles: ['wizard'] }),
      mapStaff({ id: 2, username: 'ref', roles: ['referee'] }),
      mapStaff({ id: 3, username: 'boss', roles: ['referee', 'host'] }),
    ];
    expect(sortStaff(staff).map((person) => person.id)).toEqual([3, 2, 1]);
  });

  it('groups staff by role, hosts first', () => {
    const groups = mapStaffGroups([
      mapStaff({ id: 1, username: 'ref', roles: ['referee'] }),
      mapStaff({ id: 2, username: 'boss', roles: ['host', 'referee'] }),
      mapStaff({ id: 3, username: 'x', roles: ['wizard'] }),
    ]);
    expect(groups.map((g) => bbxStaffGroupSchema.parse(g))).toMatchObject([
      { role: 'host', labelKey: 'edition.staffRoles.host', people: [{ username: 'boss' }] },
      { role: 'referee', people: [{ username: 'ref' }, { username: 'boss' }] },
      { role: 'wizard', labelKey: 'edition.staffRoleOther' },
    ]);
  });

  it('builds the maps played and the draft of a match', () => {
    const games = mapGames([
      { index: 1, team_id: 11, score: 900000, won: true, slot: 'HD1' },
      { index: 1, team_id: 10, score: 800000, won: false, slot: 'HD1' },
      { index: 0, team_id: 10, score: 1000, won: true, slot: null },
    ], 10, 11);
    expect(games).toEqual([
      { number: 1, title: null, artist: null, difficulty: null, starRating: null, coverUrl: null, margin: null, slot: null, slotColor: null, aScore: '1,000', bScore: null, winner: 'a' },
      { number: 2, title: null, artist: null, difficulty: null, starRating: null, coverUrl: null, margin: '100,000', slot: 'HD1', slotColor: '#F59E0B', aScore: '800,000', bScore: '900,000', winner: 'b' },
    ]);
    const rundown = mapRundown({ statistics: { draft: { bans: [{ side: 'blue', slot: 'DT1' }], picks: [{ side: 'red', slot: 'NM2' }] } } }, 'Red', 'Blue');
    expect(rundown).toMatchObject([
      { kind: 'ban', labelKey: 'edition.rundownBan', label: null, side: 'b', team: 'Blue', slot: 'DT1' },
      { kind: 'pick', labelKey: 'edition.rundownPick', label: null, side: 'a', team: 'Red', slot: 'NM2' },
    ]);
    // A pick takes the winner and cover of its map from the scores, or from its play in the draft.
    const played = mapRundown(
      { home_team_id: 10, away_team_id: 11, statistics: { draft: { picks: [{ side: 'red', slot: 'NM1' }, { side: 'blue', slot: 'HD1' }], phases: [{ type: 'play', status: 'done', side: 'red' }, { type: 'play', status: 'pending' }] } } },
      'Red', 'Blue',
      [{ index: 0, team_id: 11, score: 9, won: true, slot: 'NM1', metadata: { coverUrl: 'https://cdn.test/nm1.jpg' } }],
    );
    expect(played[0]).toMatchObject({ winner: 'b', winnerTeam: 'Blue', played: true, coverUrl: 'https://cdn.test/nm1.jpg' });
    expect(played[1]).toMatchObject({ winner: null, played: false });
    expect(mapRundown({}, 'Red', 'Blue')).toEqual([]);
    const detail = { ...mapMatch({ id: 1, status: 'completed' }, ctx), games, rundown, totals: null };
    expect(bbxMatchDetailSchema.parse(detail)).toBeTruthy();
  });

  it('searches names case-insensitively', () => {
    expect(matchesSearch(undefined, 'x')).toBe(true);
    expect(matchesSearch('ana', null, 'Banana')).toBe(true);
    expect(matchesSearch('zzz', 'Red', undefined)).toBe(false);
  });
});

describe('personal blocks', () => {
  it('derives what the registration page offers', () => {
    const now = new Date('2026-12-10T00:00:00Z');
    const reg = bbxRegistrationSchema.parse(buildRegistration({
      status: 'registration', teamSize: 3, teamRoster: 5, teamFormationMode: 'players',
      registrationOpensAt: '2026-12-01T00:00:00Z', registrationClosesAt: '2026-12-20T00:00:00Z',
    }, now));
    expect(reg).toMatchObject({ open: true, individual: false, playersForm: true, teamSize: 3, roster: 5, memberMin: 2, memberMax: 4 });
    expect(reg.staffRoles[0]).toEqual({ value: 'co_host', label: 'Co-host' });
    expect(buildRegistration({ status: 'active' }, now).staffRoles.map((role) => role.value)).not.toContain('host');
    expect(buildRegistration({ status: 'active', teamSize: 1 }, now)).toMatchObject({ open: false, staffOpen: true, individual: true, memberMax: 0 });
  });

  it('asks a new team for the minimum roster', () => {
    const reg = buildRegistration({ status: 'registration', teamSize: 3, teamRoster: 6, teamRosterMin: 5 }, new Date());
    expect(reg).toMatchObject({ memberMin: 4, memberMax: 5 });
    expect(reg.requirements[0]).toMatchObject({ labelKey: 'edition.formatGuide.requirements.teamsMin', labelVars: { min: 5 } });
  });

  it('explains why an appeal cannot be sent', () => {
    const screening = (over: Record<string, unknown>) => bbxScreeningSchema.parse(mapScreening({
      status: 'rejected', appealable: true, appealsOpen: true, canAppeal: false, appealStatus: null, messages: [], ...over,
    }, 'en'));
    expect(screening({ canAppeal: true }).closedLabelKey).toBeNull();
    expect(screening({ appealStatus: 'accepted' }).closedLabelKey).toBe('screening.accepted');
    expect(screening({ appealsOpen: false }).closedLabelKey).toBe('screening.appealsClosed');
    expect(screening({ appealStatus: 'denied', appealsOpen: false }).closedLabelKey).toBe('screening.closed');
    expect(screening({ appealable: false }).closedLabelKey).toBe('screening.notAppealable');
    const thread = screening({ messages: [
      { authorRole: 'player', message: 'pls', createdAt: '2026-12-01T10:00:00Z', attachments: [{ name: 'a.png', url: 'https://cdn.test/a.png' }] },
      { authorRole: 'staff', message: 'no' },
    ] }).messages;
    expect(thread).toMatchObject([{ fromStaff: false, body: 'pls', attachments: [{ name: 'a.png' }] }, { fromStaff: true, at: null }]);
    expect(mapScreening(null, 'en')).toBeNull();
  });
});

describe('what the portal pages show', () => {
  it('orders a pool by slot and sums it up', () => {
    const pool = mapMappool({
      id: 3, name: 'QF',
      poolers: [{ name: 'Ana', avatarUrl: null }],
      beatmaps: [
        { id: 1, slot: 'TB', starRating: 6.5, osuBeatmapId: 300, metadata: { coverUrl: 'https://cdn.test/tb.jpg' } },
        { id: 2, slot: 'HD1', starRating: 5.8, osuBeatmapId: 200 },
        { id: 3, slot: 'NM1', starRating: 5.1, starRatingMods: 5.3, osuBeatmapId: 100, metadata: { bpm: 180, duration: 125, beatmapSetId: 9 } },
      ],
    }, { ...ctx, slotColors: { NM: '#112233' } });
    expect(bbxMappoolSchema.parse(pool)).toBeTruthy();
    expect(pool.beatmaps.map((map) => map.slot)).toEqual(['NM1', 'HD1', 'TB']);
    expect(pool).toMatchObject({ starRangeLabel: '5.30 – 6.50', coverUrl: 'https://cdn.test/tb.jpg', beatmapCount: 3 });
    expect(pool.slotCounts[0]).toEqual({ prefix: 'NM', count: 1, color: '#112233' });
    expect(pool.beatmaps[0]).toMatchObject({
      slotColor: '#112233', bpm: '180', lengthLabel: '2:05', previewUrl: 'https://b.ppy.sh/preview/9.mp3',
      mpCommands: '# NM1\n!mp map 100\n!mp mods NF',
    });
    expect(pool.mpCommands).toContain('!mp map 200\n!mp mods HD');
  });

  it('shows the stats of a map with the mods of its slot', () => {
    const metadata = { bpm: 180, duration: 150, cs: 4, ar: 9, od: 8, hp: 5 };
    const pool = mapMappool({
      id: 3, name: 'QF', beatmaps: [{ id: 1, slot: 'DT1', starRating: 5, starRatingMods: 7, osuBeatmapId: 1, metadata }],
    }, ctx);
    expect(pool.beatmaps[0]).toMatchObject({
      starLabel: '7.00★', bpm: '270', lengthLabel: '1:40', cs: '4', ar: '10.33', od: '9.78', hp: '5',
    });
  });

  it('puts reserves last in the roster of a team', () => {
    const team = mapTeamWithPlayers({ id: 10, name: 'Red' }, [
      { id: 1, team_id: 10, username: 'sub', rank: 1, isReserve: true },
      { id: 2, team_id: 10, username: 'low', rank: 900 },
      { id: 3, team_id: 10, username: 'unranked' },
      { id: 4, team_id: 10, username: 'top', rank: 20 },
      { id: 5, team_id: 11, username: 'other', rank: 5 },
    ], ctx);
    expect(team.players.map((player) => player.username)).toEqual(['top', 'low', 'unranked', 'sub']);
    expect(team.playerCount).toBe(4);
  });

  it('averages the players over rounds by maps played', () => {
    const rows = mapStatsPlayers([
      { round_id: 1, standings: [{ player_id: 1, username: 'a', avgScore: 100, accuracy: 0.9, mapsPlayed: 1 }, { player_id: 2, username: 'b', avgScore: 300, accuracy: 0.99, mapsPlayed: 2 }] },
      { round_id: 2, standings: [{ player_id: 1, username: 'a', avgScore: 400, accuracy: 1, mapsPlayed: 3 }] },
    ], { ...ctx, lng: 'en' });
    expect(rows.map((row) => [row.name, row.avgScoreLabel, row.accuracyLabel, row.mapsPlayed]))
      .toEqual([['a', '325', '97.50%', 4], ['b', '300', '99.00%', 2]]);
  });

  it('groups matches by phase and local day, the played ones latest first', () => {
    const match = (id: number, status: string, scheduledAt: string | null) =>
      mapMatch({ id, status, scheduledAt }, { ...ctx, timeZone: 'America/Mexico_City' });
    const groups = groupMatches([
      match(1, 'completed', '2026-12-20T18:00:00Z'), match(2, 'completed', '2026-12-22T03:00:00Z'),
      match(3, 'scheduled', null), match(4, 'scheduled', '2026-12-23T18:00:00Z'), match(5, 'in_progress', '2026-12-22T18:00:00Z'),
    ], 'America/Mexico_City');
    expect(groups.map((group) => [group.phase, group.days.map((day) => [day.key, day.matches.map((row) => row.id)])])).toEqual([
      ['live', [['2026-12-22', [5]]]],
      ['upcoming', [['2026-12-23', [4]], ['unscheduled', [3]]]],
      ['finished', [['2026-12-21', [2]], ['2026-12-20', [1]]]],
    ]);
  });

  it('sums up an edition card', () => {
    expect(mapEditionCard({
      gamemode: 'fruits', teamSize: 4, minRank: 100000, maxRank: 999000,
      startsAt: '2027-02-02T12:00:00Z', endsAt: '2027-02-27T12:00:00Z',
      staff: [{ name: 'Ana', avatar: null, role: 'host' }], staff_count: 3,
    }, 'en', 'UTC')).toEqual({
      facts: ['catch', '4v4', '#100K - #999K'],
      datesLabel: 'Feb 2, 2027 - Feb 27, 2027',
      staff: [{ name: 'Ana', avatarUrl: null, role: 'host' }],
      staffMore: 2,
    });
  });
});
