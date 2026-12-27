import { describe, expect, it } from 'vitest';
import { bestFirst, draftSequence, pickBlocks, shuffled, timeoutPick } from './team-draft.js';

const limits = (min: number, max: number | null = min) => ({ min, max });
const edition = {
  teamSize: 2, teamRoster: 3,
  settings: {
    rosterRules: {
      metric: 'rank',
      tiers: [
        { name: 'T1', to: 999, perTeam: limits(1) },
        { name: 'T2', from: 1000, perTeam: limits(1, 2) },
      ],
    },
  },
};

describe('draftSequence', () => {
  it('goes back and forth in a snake, and always the same way in a linear draft', () => {
    expect(draftSequence({ order: 'snake', picksPerTeam: 3 }, 3)).toEqual([0, 1, 2, 2, 1, 0, 0, 1, 2]);
    expect(draftSequence({ order: 'linear', picksPerTeam: 2 }, 3)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(draftSequence({ order: 'linear', picksPerTeam: 2 }, 0)).toEqual([]);
  });

  it('Americas Draft Showdown: 8 captains with 7 picks each', () => {
    const sequence = draftSequence({ order: 'snake', picksPerTeam: 7 }, 8);
    expect(sequence).toHaveLength(56);
    for (let seat = 0; seat < 8; seat += 1) expect(sequence.filter((other) => other === seat)).toHaveLength(7);
  });
});

describe('pickBlocks', () => {
  const codes = (members: Array<string | null>, picksAfter: number, tiers: Array<string | null>) =>
    [...pickBlocks(edition, members, picksAfter, tiers.map((tier, id) => ({ id, tier }))).values()];

  it('stops a full tier and a full roster', () => {
    expect(codes(['T1'], 1, ['T1', 'T2', null])).toEqual(['TIER_FULL', null, null]);
    expect(codes(['T1', 'T2', 'T2'], 0, ['T2'])).toEqual(['TEAM_FULL']);
  });

  it('keeps the last pick for the tier that is missing', () => {
    expect(codes(['T2', null], 0, ['T1', 'T2'])).toEqual([null, 'TIER_NEEDED']);
    expect(codes(['T2'], 1, ['T1', 'T2'])).toEqual([null, null]);
  });

  it('lets anyone in when nobody left can fill the tier', () => {
    expect(codes(['T2', null], 0, ['T2', null])).toEqual([null, null]);
  });

  it('without tiers only the roster counts', () => {
    const plain = { teamSize: 2, teamRoster: 2 };
    expect([...pickBlocks(plain, [null], 0, [{ id: 1, tier: null }]).values()]).toEqual([null]);
  });
});

it('puts the best player first, and players without a value last', () => {
  const rows = [
    { id: 1, rank: null, rating: 1500 }, { id: 2, rank: 10, rating: null }, { id: 3, rank: 5, rating: 2000 },
  ];
  expect([...rows].sort(bestFirst(null)).map((row) => row.id)).toEqual([3, 2, 1]);
  expect([...rows].sort(bestFirst({ metric: 'rating' })).map((row) => row.id)).toEqual([3, 1, 2]);
});

it('follows the rule for a turn that runs out of time', () => {
  expect(timeoutPick('best', ['a', 'b'])).toBe('a');
  expect(timeoutPick('random', ['a', 'b'], () => 0.99)).toBe('b');
  expect(timeoutPick('skip', ['a'])).toBeNull();
  expect(timeoutPick('best', [])).toBeNull();
});

it('draws an order without losing anyone', () => {
  expect(shuffled([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
  expect(shuffled([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
});
