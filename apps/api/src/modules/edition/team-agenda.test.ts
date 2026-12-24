import { describe, expect, it } from 'vitest';
import { mapComposition, matchOutcomes, pickNextMatch, teamTasks } from './team-agenda.js';

const names = (lines: Array<{ labelKey: string }>) => lines.map((line) => line.labelKey.replace('edition.agenda.', ''));
const when = (at: string) => ({ at, label: '', dayLabel: '', timeLabel: '', zonedLabel: '' });
const match = (id: number, patch: object = {}) => ({ id, isLive: false, isFinished: false, winner: null, scheduledAt: null, ...patch });

describe('pickNextMatch', () => {
  it('prefers live, then the earliest date, then the first drawn', () => {
    const list = [match(1), match(2, { scheduledAt: when('2027-01-02T00:00:00Z') }), match(3, { scheduledAt: when('2027-01-01T00:00:00Z') })];
    expect(pickNextMatch(list)?.id).toBe(3);
    expect(pickNextMatch([...list, match(4, { isLive: true })])?.id).toBe(4);
    expect(pickNextMatch([match(6), match(5)])?.id).toBe(5);
    expect(pickNextMatch([match(1, { isFinished: true }), match(2, { winner: 'a' as const })])).toBeNull();
  });
});

describe('matchOutcomes', () => {
  const node = (id: number, state: object, next: number | null = null, loser: number | null = null) =>
    ({ id, round_id: id * 10, next_node_id: next, loser_next_node_id: loser, state });
  const roundName = (id: number | null) => (id == null ? null : `R${id}`);
  const outcomes = (current: ReturnType<typeof node>, others: Array<ReturnType<typeof node>> = [], team = 1) =>
    matchOutcomes(current, team, new Map(others.map((item) => [item.id, item])), roundName);

  it('names the rounds at stake', () => {
    const lines = outcomes(node(1, { side: 'winner' }, 2, 3), [node(2, {}), node(3, { side: 'loser' })]);
    expect(names(lines)).toEqual(['winRound', 'loseRound']);
    expect(lines.map((line) => line.labelVars.round)).toEqual(['R20', 'R30']);
    expect(names(outcomes(node(1, { side: 'loser' }, 2), [node(2, {})]))).toEqual(['winRound', 'loseOut']);
  });

  it('knows finals, groups and matches outside a bracket', () => {
    expect(names(outcomes(node(1, { side: 'grand' })))).toEqual(['winChampion', 'loseFinal']);
    expect(names(outcomes(node(1, { side: 'group' })))).toEqual(['group']);
    expect(matchOutcomes(null, 1, new Map(), roundName)).toEqual([]);
  });

  it('gives a second chance only to the team from winners', () => {
    const final = node(1, { side: 'grand', home_team_id: 1, away_team_id: 2 }, 2, 2);
    const reset = [node(2, { side: 'grand_reset' })];
    expect(names(outcomes(final, reset, 1))).toEqual(['winChampion', 'loseReset']);
    expect(names(outcomes(final, reset, 2))).toEqual(['winReset', 'loseFinal']);
  });
});

it('counts the players of each tier over what the rules ask', () => {
  const tier = { name: 'T1', count: 1, missing: 0, full: false };
  expect([
    mapComposition([{ ...tier, min: 1, max: 2 }]), mapComposition([{ ...tier, count: 0, min: 1, max: null, missing: 1 }]),
    mapComposition([{ ...tier, min: 0, max: null }]),
  ].map(([row]) => row!.countLabel)).toEqual(['1/2', '0/1+', '1']);
});

describe('teamTasks', () => {
  const input = {
    base: '/e', editionStatus: 'active', livePace: false, isCaptain: true, missingPlayers: 1, missingTiers: '1×T3', joinRequests: 2,
    proposals: 1, hasAvailability: false, undatedRival: 'Blue',
  };
  const keys = (patch: object) => names(teamTasks({ ...input, ...patch })).map((key) => key.replace('tasks.', ''));

  it('asks each member only for what they can do', () => {
    expect(keys({})).toEqual(['players', 'tiers', 'requests', 'proposals', 'date', 'availability']);
    expect(keys({ isCaptain: false })).toEqual(['availability']);
    expect(keys({ livePace: true })).toEqual(['players', 'tiers', 'requests']);
    expect(keys({ editionStatus: 'completed' })).toEqual([]);
    expect(keys({ missingPlayers: 0, missingTiers: '', joinRequests: 0, proposals: 0, hasAvailability: true, undatedRival: null })).toEqual([]);
  });
});
