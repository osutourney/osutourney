import { groupStageConfigSchema } from '@osutourney/contracts/group-stage';
import { planDivisionRounds } from '@osutourney/contracts/round-templates';
import { describe, expect, it } from 'vitest';
import { planEditionBracket, trimBracketRounds } from '../application/bracket-generator.js';
import {
  buildGroupTable, drawShape, invalidDraw, readGroupMatch, resolveDraw, type GroupMatchRow, type GroupScoreRow,
} from './group-stage.js';

const config = groupStageConfigSchema.parse({ pools: [{ groups: 2, size: 4, places: ['winners', 'losers', 'losers'] }] });
const node = (state: Record<string, unknown> = {}) => ({
  id: 1, bracket_id: 1, state: { home_team_id: 1, away_team_id: 2, ...state },
});
const match = (patch: Partial<GroupMatchRow> = {}): GroupMatchRow => ({
  id: 10, bracket_node_id: 1, home_team_id: 1, away_team_id: 2, winner_team_id: null, status: 'scheduled', result: {}, ...patch,
});
const map = (team_id: number, won: boolean, details: unknown = {}): GroupScoreRow => ({ match_id: 10, team_id, won, details });
const read = (input: Partial<Parameters<typeof readGroupMatch>[0]>) =>
  readGroupMatch({ node: node(), matches: [match()], scores: [], forfeitMaps: 5, ...input });

describe('readGroupMatch', () => {
  it('has no maps while there is no winner', () => {
    expect(read({})).toEqual({ home: 1, away: 2, winner: null });
    expect(read({ node: node({ away_team_id: null }), matches: [] })).toBeNull();
  });

  it('prefers the stored series score', () => {
    expect(read({ node: node({ winner_team_id: 2 }), matches: [match({ result: { home_score: 3, away_score: 5 } })] }))
      .toMatchObject({ winner: 2, homeMaps: 3, awayMaps: 5 });
  });

  it('counts the maps of a live match, without the ones that do not count', () => {
    const scores = [map(1, true), map(2, false), map(1, true), map(2, true), map(2, true, { countsForMatch: false })];
    expect(read({ matches: [match({ winner_team_id: 1 })], scores })).toMatchObject({ winner: 1, homeMaps: 2, awayMaps: 1 });
  });

  it('credits forfeits with the configured maps', () => {
    expect(read({ node: node({ winner_team_id: 2, forfeit: true }) })).toMatchObject({ homeMaps: 0, awayMaps: 5 });
    expect(read({ matches: [match({ winner_team_id: 1, result: { forfeit: true } })] })).toMatchObject({ homeMaps: 5, awayMaps: 0 });
  });
});

describe('resolveDraw', () => {
  const entrants = [1, 2, 3, 4, 5, 6, 7, 8];
  const stored = { draw: [[8, 7, 6, 5], [1, 2, 3, 4]], shape: drawShape(config), closed: false, bypass: [], winners: [], losers: [] };

  it('keeps the stored draw while teams and setup are the same', () => {
    expect(resolveDraw({ config, entrants, stored })).toBe(stored.draw);
  });

  it('draws again when a team or the setup changes', () => {
    expect(resolveDraw({ config, entrants: [...entrants.slice(1), 9], stored })?.flat()).toContain(9);
    const smaller = { ...config, pools: [{ ...config.pools[0]!, groups: 4, size: 2 }] };
    expect(resolveDraw({ config: smaller, entrants, stored })).toHaveLength(4);
  });

  it('waits for staff in manual mode and for enough teams', () => {
    expect(resolveDraw({ config: { ...config, draw: 'manual' }, entrants, stored: null })).toBeNull();
    expect(resolveDraw({ config: { ...config, draw: 'manual' }, entrants, stored })).toBe(stored.draw);
    expect(resolveDraw({ config, entrants: [1, 2, 3], stored: null })).toBeNull();
  });

  it('rejects draws by hand with missing, repeated or lonely teams', () => {
    expect(invalidDraw(config, entrants, stored.draw)).toBeNull();
    expect(invalidDraw(config, entrants, [entrants])).toMatch(/number of groups/);
    expect(invalidDraw(config, entrants, [[1, 2, 3, 4], [5, 6, 7, 7]])).toMatch(/exactly one/);
    expect(invalidDraw(config, entrants, [entrants.slice(1), [1]])).toMatch(/at least two/);
  });
});

describe('buildGroupTable', () => {
  it('reports ties only when every match is decided', () => {
    const circle = [[1, 2], [2, 3], [3, 1]].map(([home, away]) =>
      ({ home: home!, away: away!, winner: home!, homeMaps: 5, awayMaps: 4 }));
    const base = { bracketId: 1, name: 'Group A', pool: 0, teamIds: [1, 2, 3], config, double: true };
    expect(buildGroupTable({ ...base, matches: circle })).toMatchObject({ pending: 0, ties: [[1, 2, 3]] });
    expect(buildGroupTable({ ...base, matches: circle, tieOrder: [2, 3, 1] }).rows.map((row) => row.teamId)).toEqual([2, 3, 1]);
    const open = [...circle.slice(1), { ...circle[0]!, winner: null }];
    expect(buildGroupTable({ ...base, matches: open })).toMatchObject({ pending: 1, ties: [] });
  });
});

describe('bracket fed by groups', () => {
  const rounds = planDivisionRounds({ enabledCodes: ['groups', 'f', 'gf'], bracketType: 'double', losersEntrants: 4 })
    .filter((round) => round.settings.code !== 'groups')
    .map((round, index) => ({ id: index + 1, index, name: round.name, phase_id: null, division_id: 1, settings: round.settings }));

  it('shows the whole tree before the groups close', () => {
    const skeleton = planEditionBracket({ rounds, seeds: [], losersEntrants: 4, bracketType: 'double' });
    const seeded = planEditionBracket({ rounds, seeds: [1, 2], losersSeeds: [3, 4, 5, 6], bracketType: 'double' });
    expect(skeleton.nodes.map((entry) => entry.key)).toEqual(seeded.nodes.map((entry) => entry.key));
    expect(skeleton.nodes.every((entry) => entry.home_team_id == null && entry.away_team_id == null)).toBe(true);
  });

  it('keeps the extra losers rounds when it trims the ladder', () => {
    expect(trimBracketRounds(rounds, 2, 'double', 4)).toHaveLength(rounds.length);
  });
});
