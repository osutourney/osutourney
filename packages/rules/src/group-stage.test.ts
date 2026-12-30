import { describe, expect, it } from 'vitest';
import {
  applyTieOrder,
  blockingGroupTies,
  drawGroups,
  groupPairings,
  groupsFromMatches,
  groupSlots,
  groupStageTotals,
  qualifyFromGroups,
  rankGroup,
  readGroupStageConfig,
  splitGroupBypass,
  type GroupMatchResult,
} from './group-stage.js';
import { groupStageConfigSchema } from '@osutourney/contracts/group-stage';
import { planDivisionRounds } from './round-templates.js';

const ids = (count: number, from = 1) => Array.from({ length: count }, (_, i) => from + i);
const match = (home: number, away: number, homeMaps: number, awayMaps: number): GroupMatchResult =>
  ({ home, away, homeMaps, awayMaps, winner: homeMaps > awayMaps ? home : away });

/** 5WC 2026: Challenger (seeds 9–24) and Contender (25–40), four groups of four each. */
const fiveDigit = groupStageConfigSchema.parse({
  draw: 'pots',
  pools: [
    { name: 'Challenger', groups: 4, size: 4, places: ['winners', 'winners', 'losers', 'losers'] },
    { name: 'Contender', groups: 4, size: 4, places: ['losers', 'losers', 'out', 'out'] },
  ],
});
/** Americas Draft Showdown, assuming two groups of four. */
const showdown = groupStageConfigSchema.parse({
  pools: [{ groups: 2, size: 4, places: ['winners', 'losers', 'losers'] }],
  tiebreakers: ['maps_won', 'map_diff', 'head_to_head'],
});

/** Every match won by the lower id, by a different margin per group. */
const favourites = (groups: number[][], double: boolean, config = fiveDigit) => qualifyFromGroups({
  config,
  tables: groups.map((teams) => rankGroup({
    teamIds: teams,
    matches: groupPairings(teams).map(({ home, away }) => (home < away ? match(home, away, 5, 2) : match(home, away, 2, 5))),
  })),
  bypass: config === fiveDigit ? ids(8) : [],
  seeds: ids(40),
  double,
});

describe('group setup', () => {
  it('counts teams and destinations', () => {
    expect(groupStageTotals(fiveDigit, true)).toEqual({ groups: 8, teams: 32, winners: 8, losers: 16 });
    expect(groupStageTotals(showdown, true)).toEqual({ groups: 2, teams: 8, winners: 2, losers: 4 });
    // Without a losers bracket those places are eliminated.
    expect(groupStageTotals(showdown, false)).toMatchObject({ winners: 2, losers: 0 });
  });

  it('names groups across categories', () => {
    expect(groupSlots(fiveDigit).map((slot) => slot.name)).toEqual([
      ...['A', 'B', 'C', 'D'].map((letter) => `Challenger · Group ${letter}`),
      ...['E', 'F', 'G', 'H'].map((letter) => `Contender · Group ${letter}`),
    ]);
  });

  it('ignores missing or broken setups', () => {
    expect(readGroupStageConfig({})).toBeNull();
    expect(readGroupStageConfig({ groupStage: { pools: [] } })).toBeNull();
    expect(readGroupStageConfig({ groupStage: { pools: [{ groups: 20, size: 4 }, { groups: 20, size: 4 }] } })).toBeNull();
  });
});

describe('draw', () => {
  it('takes the bypass seeds out of the groups', () => {
    const split = splitGroupBypass(ids(40), { enabled: true, seedFrom: 1, seedTo: 8 });
    expect(split.bypass).toEqual(ids(8));
    expect(split.entrants).toEqual(ids(32, 9));
    expect(splitGroupBypass(ids(4), { enabled: false, seedFrom: 1, seedTo: 2 })).toEqual({ bypass: [], entrants: ids(4) });
  });

  it('snakes seeds so the groups are even', () => {
    expect(drawGroups(showdown, ids(8))).toEqual([[1, 4, 5, 8], [2, 3, 6, 7]]);
  });

  it('puts one team of each pot in every group of its category', () => {
    let state = 7;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const groups = drawGroups(fiveDigit, ids(32, 9), random);
    expect(groups).toHaveLength(8);
    const potOf = (seed: number) => Math.floor((seed - 9) / 4) % 4;
    for (const group of groups) expect(group.map(potOf)).toEqual([0, 1, 2, 3]);
    expect(groups.slice(0, 4).flat().sort((a, b) => a - b)).toEqual(ids(16, 9));
    expect(groups.slice(4).flat().sort((a, b) => a - b)).toEqual(ids(16, 25));
  });

  it('spreads a field that is not complete', () => {
    expect(drawGroups(showdown, ids(5)).map((group) => group.length)).toEqual([3, 2]);
  });

  it.each([2, 3, 4, 5, 6, 7, 8])('plays a full round robin with %i teams', (count) => {
    const pairings = groupPairings(ids(count));
    expect(pairings).toHaveLength((count * (count - 1)) / 2);
    expect(new Set(pairings.map(({ home, away }) => [home, away].sort().join('v'))).size).toBe(pairings.length);
    for (const day of new Set(pairings.map((pairing) => pairing.matchday))) {
      const teams = pairings.filter((pairing) => pairing.matchday === day).flatMap(({ home, away }) => [home, away]);
      expect(new Set(teams).size).toBe(teams.length);
    }
  });
});

describe('rankGroup', () => {
  const order = (rows: ReturnType<typeof rankGroup>) => rows.map((row) => row.teamId);

  it('uses map difference before head-to-head, and the other way around when configured', () => {
    // 1 and 2 have two wins each: 2 beat 1, but 1 has a much better map difference.
    const matches = [match(1, 2, 4, 5), match(1, 3, 5, 0), match(1, 4, 5, 0), match(2, 3, 4, 5), match(2, 4, 5, 4), match(3, 4, 0, 5)];
    expect(order(rankGroup({ teamIds: ids(4), matches }))).toEqual([1, 2, 4, 3]);
    expect(order(rankGroup({ teamIds: ids(4), matches, tiebreakers: ['head_to_head'] }))).toEqual([2, 1, 4, 3]);
  });

  it('counts wins and maps, and leaves pending matches out', () => {
    const rows = rankGroup({ teamIds: [1, 2, 3], matches: [match(1, 2, 5, 3), { home: 1, away: 3, winner: null }] });
    expect(rows[0]).toMatchObject({ teamId: 1, rank: 1, played: 1, wins: 1, mapsWon: 5, mapsLost: 3, mapDiff: 2, tie: null });
    expect(order(rows)).toEqual([1, 3, 2]);
  });

  it('flags a perfect circle as a tie until staff decide', () => {
    const matches = [match(1, 2, 5, 3), match(2, 3, 5, 3), match(3, 1, 5, 3)];
    const rows = rankGroup({ teamIds: [1, 2, 3], matches });
    expect(rows.map((row) => row.tie)).toEqual([0, 0, 0]);
    expect(blockingGroupTies(showdown.pools[0]!, rows, true)).toEqual([[1, 2, 3]]);
    const solved = rankGroup({ teamIds: [1, 2, 3], matches, manualOrder: [3, 1, 2] });
    expect(order(solved)).toEqual([3, 1, 2]);
    expect(blockingGroupTies(showdown.pools[0]!, solved, true)).toEqual([]);
    expect(applyTieOrder(rows, [3, 1, 2])).toEqual(solved);
  });

  it('does not block on a tie between teams with the same destination', () => {
    const rows = rankGroup({ teamIds: ids(4), matches: [1, 2, 3].map((id) => match(id, 4, 5, 0)) });
    expect(blockingGroupTies({ name: '', groups: 1, size: 4, places: ['losers', 'losers', 'losers'] }, rows, true)).toEqual([]);
  });

  it('finds the groups of matches created by hand', () => {
    expect(groupsFromMatches([match(1, 2, 1, 0), match(3, 2, 1, 0), match(10, 11, 1, 0)])).toEqual([[1, 2, 3], [10, 11]]);
    expect(groupsFromMatches([])).toEqual([]);
  });
});

describe('qualifyFromGroups', () => {
  it('5WC: 8 direct + 8 to winners and 16 to losers, without first-round rematches', () => {
    const groups = drawGroups({ ...fiveDigit, draw: 'snake' }, ids(32, 9));
    const { winners, losers } = favourites(groups, true);
    expect(winners.slice(0, 8)).toEqual(ids(8));
    expect(winners).toHaveLength(16);
    expect(losers).toHaveLength(16);
    expect(new Set([...winners, ...losers]).size).toBe(32);
    const groupOf = (id: number) => groups.findIndex((group) => group.includes(id));
    for (let i = 0; i < 8; i += 1) expect(groupOf(losers[i]!)).not.toBe(groupOf(losers[15 - i]!));
  });

  it('Draft Showdown: winners up, second and third to losers without a rematch', () => {
    const groups = drawGroups(showdown, ids(8));
    const { winners, losers } = favourites(groups, true, showdown);
    expect(winners).toEqual([1, 2]);
    expect([...losers].sort((a, b) => a - b)).toEqual([3, 4, 5, 6]);
    const groupOf = (id: number) => groups.findIndex((group) => group.includes(id));
    expect(groupOf(losers[0]!)).not.toBe(groupOf(losers[3]!));
    expect(groupOf(losers[1]!)).not.toBe(groupOf(losers[2]!));
  });

  it('plans the extra losers rounds direct entrants need', () => {
    const plan = (losersEntrants: number) => planDivisionRounds({
      enabledCodes: ['groups', 'f', 'gf'], bracketType: 'double', losersEntrants,
    }).filter((round) => round.settings.side === 'losers').map((round) => round.settings.stageCode);
    expect(plan(0)).toEqual([]);
    expect(plan(4)).toEqual(['f', 'f', 'gf']);
  });
});
