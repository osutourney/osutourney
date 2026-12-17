import { describe, expect, it } from 'vitest';
import {
  isLoserRound,
  planEditionBracket,
  resolveBracketCapacity,
  trimBracketRounds,
  type BracketRoundRef,
} from './bracket-generator.js';

const rounds: BracketRoundRef[] = [
  { id: 10, index: 0, name: 'Quarterfinal', phase_id: null, division_id: null },
  { id: 11, index: 1, name: 'Semifinal', phase_id: null, division_id: null },
];

function playIns(plan: ReturnType<typeof planEditionBracket>) {
  return plan.nodes.filter((node) => node.play_in);
}

function roundNode(plan: ReturnType<typeof planEditionBracket>, key: string) {
  const node = plan.nodes.find((candidate) => candidate.key === key);
  if (!node) throw new Error(`Missing node ${key}`);
  return node;
}

describe('planEditionBracket play-in overflow', () => {
  it('keeps qualifier mode historical slicing without extra nodes', () => {
    const plan = planEditionBracket({
      rounds,
      seeds: [1, 2, 3, 4, 5, 6],
      bracketType: 'single',
      leftoverMode: 'qualifiers',
    });

    expect(plan.capacity).toBe(4);
    expect(plan.seeds).toEqual([1, 2, 3, 4]);
    expect(plan.play_in_seeds).toEqual([]);
    expect(playIns(plan)).toHaveLength(0);
  });

  it('creates one play-in match per extra team and feeds the lowest bracket slots', () => {
    const plan = planEditionBracket({
      rounds,
      seeds: [1, 2, 3, 4, 5, 6],
      bracketType: 'single',
      leftoverMode: 'bracket_nodes',
    });

    expect(plan.capacity).toBe(4);
    expect(plan.play_in_seeds).toEqual([3, 4, 5, 6]);
    const extraNodes = playIns(plan);
    expect(extraNodes).toHaveLength(2);
    expect(extraNodes.map((node) => [node.home_team_id, node.away_team_id])).toEqual([
      [3, 4],
      [5, 6],
    ]);
    expect(extraNodes.every((node) => node.side === 'play_in' && node.round_id === 10)).toBe(true);

    // Seeding order for four slots is [1, 4, 2, 3]: direct seeds 1 and 2 stay
    // in their slots, while play-in winners occupy the slots for seeds 4 and 3.
    const first = roundNode(plan, 'w-0-0');
    const second = roundNode(plan, 'w-0-1');
    expect([first.home_team_id, second.home_team_id]).toEqual([1, 2]);
    expect([first.away_team_id, second.away_team_id]).toEqual([null, null]);
    expect(extraNodes[0]?.next_key).toBe('w-0-0');
    expect(extraNodes[0]?.next_slot).toBe('away');
    expect(extraNodes[1]?.next_key).toBe('w-0-1');
    expect(extraNodes[1]?.next_slot).toBe('away');
  });

  it('rejects overflow that cannot be resolved by a single play-in round', () => {
    expect(() => planEditionBracket({
      rounds,
      seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      bracketType: 'single',
      leftoverMode: 'bracket_nodes',
    })).toThrow(/Too many teams for a single play-in round/);
  });
});

describe('bracket skeleton and trimming', () => {
  const sixteen: BracketRoundRef[] = [
    { id: 1, index: 0, name: 'Round of 16', phase_id: null, division_id: 5 },
    { id: 2, index: 1, name: 'Quarterfinals', phase_id: null, division_id: 5 },
    { id: 3, index: 2, name: 'Semifinals', phase_id: null, division_id: 5 },
    { id: 4, index: 3, name: 'Finals', phase_id: null, division_id: 5 },
  ];

  it('plans the whole tree from the rounds when there are no teams yet', () => {
    const plan = planEditionBracket({ rounds: sixteen, seeds: [], bracketType: 'single' });
    expect(plan.capacity).toBe(16);
    expect(plan.nodes).toHaveLength(15);
    expect(plan.nodes.every((node) => node.home_team_id === null && node.away_team_id === null)).toBe(true);
    expect(plan.nodes.every((node) => node.winner_team_id === null)).toBe(true);
  });

  it('drops the rounds a small field cannot fill', () => {
    expect(trimBracketRounds(sixteen, 16, 'single').map((round) => round.id)).toEqual([1, 2, 3, 4]);
    expect(trimBracketRounds(sixteen, 9, 'single').map((round) => round.id)).toEqual([1, 2, 3, 4]);
    expect(trimBracketRounds(sixteen, 8, 'single').map((round) => round.id)).toEqual([2, 3, 4]);
    expect(trimBracketRounds(sixteen, 3, 'single').map((round) => round.id)).toEqual([3, 4]);
    expect(trimBracketRounds(sixteen, 2, 'single').map((round) => round.id)).toEqual([4]);
  });

  it('keeps every round while the field is still unknown', () => {
    expect(trimBracketRounds(sixteen, 0, 'single')).toHaveLength(4);
    expect(trimBracketRounds(sixteen, 1, 'single')).toHaveLength(4);
  });

  it('trims double elimination to the winner side that fits', () => {
    const seven: BracketRoundRef[] = Array.from({ length: 7 }, (_, index) => ({
      id: index + 1, index, name: `R${index + 1}`, phase_id: null, division_id: 5,
    }));
    const trimmed = trimBracketRounds(seven, 8, 'double');
    const plan = planEditionBracket({ rounds: trimmed, seeds: [1, 2, 3, 4, 5, 6, 7, 8], bracketType: 'double' });
    expect(plan.capacity).toBe(8);
  });
});

describe('losers rounds and capacity codes', () => {
  const test02Style: BracketRoundRef[] = [
    { id: 1, index: 0, name: 'Round of 32', phase_id: null, division_id: 1, settings: { code: 'ro32', type: 'bracket' } },
    { id: 2, index: 1, name: 'Round of 16', phase_id: null, division_id: 1, settings: { code: 'ro16', type: 'bracket' } },
    { id: 3, index: 2, name: 'Quarterfinals', phase_id: null, division_id: 1, settings: { code: 'qf', type: 'bracket' } },
    { id: 4, index: 3, name: 'Semifinals', phase_id: null, division_id: 1, settings: { code: 'sf', type: 'bracket' } },
    { id: 5, index: 4, name: 'Finals', phase_id: null, division_id: 1, settings: { code: 'f', type: 'bracket' } },
    { id: 6, index: 5, name: 'Grand finals', phase_id: null, division_id: 1, settings: { code: 'gf', type: 'bracket' } },
    { id: 7, index: 6, name: 'Losers round 1', phase_id: null, division_id: 1, settings: { type: 'bracket', side: 'losers' } },
    { id: 8, index: 7, name: 'Losers round 2', phase_id: null, division_id: 1, settings: { type: 'bracket', side: 'losers' } },
    { id: 9, index: 8, name: 'Losers round 3', phase_id: null, division_id: 1, settings: { type: 'bracket', side: 'losers' } },
    { id: 10, index: 9, name: 'Losers round 4', phase_id: null, division_id: 1, settings: { type: 'bracket', side: 'losers' } },
  ];

  it('detects losers rounds by side', () => {
    expect(isLoserRound(test02Style[6]!)).toBe(true);
    expect(isLoserRound(test02Style[0]!)).toBe(false);
  });

  it('sizes capacity from Ro32 even when losers rounds are present', () => {
    expect(resolveBracketCapacity({
      winnerRounds: test02Style.filter((round) => !isLoserRound(round)),
    })).toBe(32);

    const plan = planEditionBracket({
      rounds: test02Style,
      seeds: [],
      bracketType: 'double',
      leftoverMode: 'qualifiers',
      capacityHint: 32,
    });
    expect(plan.capacity).toBe(32);
    expect(plan.bracket_type).toBe('double_elim');
    // Ro32 first round = 16 matches; must not be 512 from 2^10.
    expect(plan.nodes.filter((node) => node.side === 'winner' && node.key.startsWith('w-0-'))).toHaveLength(16);
    expect(plan.nodes.every((node) => node.home_team_id === null && node.away_team_id === null)).toBe(true);
  });

  it('does not let losers rounds inflate single-elim capacity', () => {
    const plan = planEditionBracket({
      rounds: test02Style,
      seeds: Array.from({ length: 100 }, (_, i) => i + 1),
      bracketType: 'single',
      leftoverMode: 'qualifiers',
    });
    expect(plan.capacity).toBe(32);
    expect(plan.seeds).toHaveLength(32);
    expect(plan.nodes.filter((node) => node.side === 'loser')).toHaveLength(0);
  });

  it('trims only winner rounds when losers are explicit', () => {
    const trimmed = trimBracketRounds(test02Style, 8, 'double');
    expect(trimmed.filter((round) => !isLoserRound(round)).map((round) => round.id)).toEqual([3, 4, 5, 6]);
    // One loser round per winner ladder step (includes first-round drops; gf excluded).
    expect(trimmed.filter((round) => isLoserRound(round))).toHaveLength(3);
  });

  it('drops first-round winners losers into losers column 0', () => {
    const plan = planEditionBracket({
      rounds: test02Style,
      seeds: [],
      bracketType: 'double',
      leftoverMode: 'qualifiers',
      capacityHint: 32,
    });
    const first = plan.nodes.find((node) => node.key === 'w-0-0');
    const pair = plan.nodes.find((node) => node.key === 'w-0-1');
    expect(first?.loser_next_key).toBe('l-0-0');
    expect(first?.loser_next_slot).toBe('home');
    expect(pair?.loser_next_key).toBe('l-0-0');
    expect(pair?.loser_next_slot).toBe('away');
    expect(plan.nodes.some((node) => node.key === 'l-0-0')).toBe(true);
    expect(plan.nodes.find((node) => node.key === 'l-0-0')?.next_key).toBe('l-1-0');
  });
});