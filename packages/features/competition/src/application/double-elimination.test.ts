import { describe, expect, it } from 'vitest';
import { planDivisionRounds, bracketRoundCodes, type RoundCode } from '@osutourney/contracts/round-templates';
import type { BracketNode, BracketRepository } from '../domain/index.js';
import { planEditionBracket, trimBracketRounds, type BracketPlan, type BracketRoundRef } from './bracket-generator.js';
import { planStageInheritance, adoptStage } from './round-automation.js';
import { advanceBracketNode } from './rounds-brackets.js';

const audit = async () => undefined;

function doubleRounds(codes: RoundCode[]): BracketRoundRef[] {
  return planDivisionRounds({ enabledCodes: codes, bracketType: 'double' }).map((round, index) => ({
    id: index + 1, index, name: round.name, phase_id: null, division_id: 1, settings: round.settings,
  }));
}

function roundsFor(teams: number) {
  return trimBracketRounds(doubleRounds([...bracketRoundCodes(64), 'gf']), teams, 'double');
}

const ids = (count: number, from = 1) => Array.from({ length: count }, (_, i) => from + i);

/** In-memory bracket with the same links `generateEditionBracket` stores. */
function store(plan: BracketPlan) {
  const idOf = new Map(plan.nodes.map((node, i) => [node.key, i + 1]));
  const nodes = new Map<number, BracketNode>(plan.nodes.map((node, i) => [i + 1, {
    id: i + 1,
    next_node_id: node.next_key ? idOf.get(node.next_key)! : null,
    loser_next_node_id: node.loser_next_key ? idOf.get(node.loser_next_key)! : null,
    state: {
      side: node.side,
      home_team_id: node.home_team_id,
      away_team_id: node.away_team_id,
      winner_team_id: node.winner_team_id,
      next_slot: node.next_slot,
      loser_next_slot: node.loser_next_slot,
    },
  }]));
  const repo = {
    getNode: async (id: number) => nodes.get(id),
    updateNodeState: async (id: number, state: Record<string, unknown>) => {
      const next = { ...nodes.get(id)!, state: { ...nodes.get(id)!.state, ...state } };
      nodes.set(id, next);
      return next;
    },
  } as unknown as BracketRepository;
  return { nodes, repo };
}

/** Plays every match in order. `homeWins` decides each one. */
async function play(plan: BracketPlan, homeWins: (index: number) => boolean) {
  const { nodes, repo } = store(plan);
  const losses = new Map<number, number>();
  const pairs: string[] = [];
  let played = 0;
  for (const id of nodes.keys()) {
    const { state } = nodes.get(id)!;
    if (state.winner_team_id != null) continue;
    const home = state.home_team_id as number;
    const away = state.away_team_id as number;
    expect(typeof home, `node ${plan.nodes[id - 1]!.key} home`).toBe('number');
    expect(typeof away, `node ${plan.nodes[id - 1]!.key} away`).toBe('number');
    expect(home).not.toBe(away);
    const winner = homeWins(id) ? home : away;
    const loser = winner === home ? away : home;
    losses.set(loser, (losses.get(loser) ?? 0) + 1);
    pairs.push([home, away].sort((a, b) => a - b).join('-'));
    played += 1;
    await advanceBracketNode(repo, audit, id, winner);
  }
  return { played, losses, pairs, last: [...nodes.values()].at(-1)! };
}

describe('double elimination', () => {
  it.each(ids(61, 4))('is playable to a champion with %i teams', async (teams) => {
    const plan = planEditionBracket({ rounds: roundsFor(teams), seeds: ids(teams), bracketType: 'double' });

    // Every match gets exactly two teams, from its seeds or from two different feeds.
    for (const node of plan.nodes) {
      if (node.winner_team_id != null) continue;
      const slots = [
        ...(node.home_team_id != null ? ['home'] : []),
        ...(node.away_team_id != null ? ['away'] : []),
        ...plan.nodes.filter((other) => other.next_key === node.key && other.winner_team_id == null)
          .map((other) => other.next_slot),
        ...plan.nodes.filter((other) => other.loser_next_key === node.key).map((other) => other.loser_next_slot),
      ];
      expect(slots.sort(), node.key).toEqual(['away', 'home']);
    }

    for (const homeWins of [() => true, () => false, (id: number) => (id * 7) % 3 === 0]) {
      const result = await play(plan, homeWins);
      expect(result.played).toBe(2 * teams - 2);
      const champion = result.last.state.winner_team_id as number;
      const eliminated = [...result.losses].filter(([team]) => team !== champion);
      expect(eliminated).toHaveLength(teams - 1);
      // Only the grand final loser may leave with a single loss (no reset).
      expect(eliminated.filter(([, count]) => count !== 2).length).toBeLessThanOrEqual(1);
    }
  });

  it('stores one node per losers round match with the matching stage', () => {
    const rounds = doubleRounds(['ro16', 'qf', 'sf', 'f', 'gf']);
    const plan = planEditionBracket({ rounds, seeds: [], bracketType: 'double' });
    expect(plan.nodes).toHaveLength(30);
    const perRound = rounds.map((round) => [
      (round.settings as { code: string }).code,
      plan.nodes.filter((node) => node.round_id === round.id).length,
    ]);
    expect(perRound).toEqual([
      ['ro16', 8], ['qf', 4], ['sf', 2], ['f', 1], ['gf', 1],
      ['lr1', 4], ['lr2', 4], ['lr3', 2], ['lr4', 2], ['lr5', 1], ['lr6', 1],
    ]);
  });

  it('stays complete when an old division has too few losers rounds', async () => {
    const rounds = doubleRounds(['qf', 'sf', 'f', 'gf']).slice(0, 6);
    const plan = planEditionBracket({ rounds, seeds: ids(8), bracketType: 'double' });
    expect((await play(plan, () => true)).played).toBe(14);
    // The missing losers final is played with the grand finals stage.
    expect(plan.nodes.find((node) => node.key === 'l-3-0')?.round_id).toBe(4);
  });

  it('does not repeat a winners match in the first losers drop', () => {
    const plan = planEditionBracket({ rounds: roundsFor(32), seeds: ids(32), bracketType: 'double' });
    for (let i = 0; i < 8; i += 1) {
      const target = plan.nodes.find((node) => node.key === `w-1-${i}`)!.loser_next_key!;
      const fromFirst = [2 * i, 2 * i + 1].map((k) => plan.nodes.find((node) => node.key === `w-0-${k}`)!.loser_next_key);
      const survivorsFrom = plan.nodes.filter((node) => node.next_key === target).map((node) => node.key);
      expect(survivorsFrom.some((key) => fromFirst.includes(key))).toBe(false);
    }
  });

  it('does not declare a bye team champion', () => {
    const plan = planEditionBracket({
      rounds: trimBracketRounds(roundsFor(8).filter((round) => (round.settings as { side?: string }).side !== 'losers'
        && (round.settings as { code?: string }).code !== 'gf'), 6, 'single'),
      seeds: ids(6),
      bracketType: 'single',
    });
    const semi = plan.nodes.find((node) => node.key === 'w-1-0')!;
    expect([semi.home_team_id, semi.away_team_id, semi.winner_team_id]).toEqual([1, null, null]);
    expect(plan.nodes.find((node) => node.key === 'w-2-0')?.home_team_id).toBeNull();
  });
});

describe('direct losers entrants', () => {
  it('builds the 5WC 2026 bracket: 16 winners + 16 losers in 46 matches', async () => {
    const plan = planEditionBracket({
      rounds: doubleRounds(['ro16', 'qf', 'sf', 'f', 'gf']),
      seeds: ids(16),
      losersSeeds: ids(16, 17),
      bracketType: 'double',
    });
    const pairings = (prefix: string) => plan.nodes.filter((node) => node.key.startsWith(prefix))
      .map((node) => [node.home_team_id, node.away_team_id].sort((a, b) => a! - b!).join('v')).sort();
    expect(pairings('w-0-')).toEqual(['1v16', '8v9', '4v13', '5v12', '2v15', '7v10', '3v14', '6v11'].sort());
    expect(pairings('l-0-')).toEqual(
      ['17v32', '24v25', '20v29', '21v28', '18v31', '23v26', '19v30', '22v27'].sort(),
    );
    const result = await play(plan, (id) => id % 2 === 0);
    expect(result.played).toBe(46);
  });

  it('supports two winners and four losers entrants (Americas Draft Showdown)', async () => {
    const plan = planEditionBracket({
      rounds: doubleRounds(['f', 'gf']),
      seeds: [1, 2],
      losersSeeds: [3, 4, 5, 6],
      bracketType: 'double',
    });
    // 4 → 2 → 1, then the winners final loser, then the grand final.
    expect((await play(plan, () => true)).played).toBe(6);
  });

  it('gives a losers bye when the entrants are not a power of two', async () => {
    const plan = planEditionBracket({
      rounds: doubleRounds(['sf', 'f', 'gf']), seeds: ids(4), losersSeeds: ids(3, 5), bracketType: 'double',
    });
    const { played, losses } = await play(plan, () => true);
    // The three beaten winners teams lose twice and the three losers teams once.
    expect(played).toBe(9);
    expect([...losses.keys()]).toHaveLength(6);
  });
});

describe('grand final reset', () => {
  const plan = () => planEditionBracket({
    rounds: doubleRounds(['sf', 'f', 'gf']), seeds: ids(4), bracketType: 'double', grandFinalReset: true,
  });

  it('skips the second final when the undefeated team wins', async () => {
    const { played, last } = await play(plan(), () => true);
    expect(played).toBe(6);
    expect(last.state).toMatchObject({ side: 'grand_reset', skipped: true, winner_team_id: 1 });
  });

  it('plays the second final when the losers-side team wins the first', async () => {
    const { played, losses, last } = await play(plan(), (id) => id !== 6);
    expect(played).toBe(7);
    const champion = last.state.winner_team_id as number;
    expect([...losses].filter(([team]) => team !== champion).every(([, count]) => count === 2)).toBe(true);
  });
});

describe('losers rounds follow their winners stage', () => {
  const at = (day: number) => new Date(Date.UTC(2027, 0, day));
  const round = (id: number, settings: Record<string, unknown>, day?: number) => ({
    id, name: `R${id}`, division_id: 1, startsAt: day ? at(day) : null, endsAt: day ? at(day + 1) : null, settings,
  });
  const stage = round(1, { code: 'sf', type: 'bracket', mappool_id: 7, draft: { bestOf: 11 } }, 5);
  const losers = round(2, { code: 'lr2', stageCode: 'sf', side: 'losers', type: 'bracket', enabled: true });

  it('copies mappool, best of and dates, and settles', () => {
    const [patch] = planStageInheritance([stage, losers]);
    expect(patch).toMatchObject({ id: 2, startsAt: at(5), settings: { code: 'lr2', mappool_id: 7, draft: { bestOf: 11 } } });
    expect(planStageInheritance([stage, { ...losers, ...patch! }])).toEqual([]);
  });

  it('uses pools linked the old way and leaves customized rounds alone', () => {
    const bare = round(1, { code: 'sf', type: 'bracket' });
    expect(planStageInheritance([bare, losers], new Map([[1, 33]]))[0]?.settings.mappool_id).toBe(33);
    const custom = { ...losers, settings: { ...losers.settings, stageOverride: true } };
    expect(planStageInheritance([stage, custom])).toEqual([]);
  });

  it('adopts rounds created before stages, keeping what staff configured', () => {
    const planned = planDivisionRounds({ enabledCodes: ['qf', 'sf', 'f', 'gf'], bracketType: 'double' })[4]!;
    const old = { name: 'Losers round 1', startsAt: null, endsAt: null, settings: { code: 'lr1', side: 'losers' } };
    expect(adoptStage(old, planned)).toEqual({
      name: 'Semifinals · Losers', settings: { code: 'lr1', side: 'losers', stageCode: 'sf' },
    });
    expect(adoptStage({ ...old, settings: { ...old.settings, mappool_id: 4 } }, planned)?.settings)
      .toMatchObject({ stageCode: 'sf', stageOverride: true, mappool_id: 4 });
  });
});
