import { describe, expect, it, vi } from 'vitest';
import { forfeitLobby } from './application/lobbies.js';
import { resolvePlayedMatch, settleLobbyResult } from './application/match-result.js';
import { propagatedState } from './domain/index.js';

const won = (index: number, team_id: number, details = {}) => ({ index, team_id, won: true, details });
const draft = (score: { red: number; blue: number }, firstTo = 2) => ({ draft: { score, rules: { firstTo } } });

describe('resolvePlayedMatch', () => {
  it('uses the score of the draft once a team reaches first-to', () => {
    expect(resolvePlayedMatch({ red: 11, blue: 22, result: draft({ red: 1, blue: 2 }), scores: [] }))
      .toEqual({ winnerTeamId: 22, score: { red: 1, blue: 2 } });
    expect(resolvePlayedMatch({ red: 11, blue: 22, result: draft({ red: 1, blue: 0 }), scores: [] })).toBeUndefined();
  });

  it('counts the maps won when nobody kept the score', () => {
    const scores = [won(2, 22), won(0, 11), won(1, 11), won(3, 22), won(4, 22)];
    expect(resolvePlayedMatch({ red: 11, blue: 22, result: draft({ red: 0, blue: 0 }), scores }))
      .toEqual({ winnerTeamId: 11, score: { red: 2, blue: 0 } });
    expect(resolvePlayedMatch({ red: 11, blue: 22, result: {}, scores: [won(0, 11), won(1, 22)] })).toBeUndefined();
    expect(resolvePlayedMatch({
      red: 11, blue: 22, result: {}, scores: [won(0, 11), won(1, 22, { countsForMatch: false })],
    })?.winnerTeamId).toBe(11);
  });
});

function setup(result: Record<string, unknown>, settings: Record<string, unknown> = {}) {
  const lobby = { id: 1, edition_id: 3, status: 'closed', settings: { bracket_node_id: 5, ...settings } };
  const match: Record<string, unknown> & { id: number } = {
    id: 100, bracket_node_id: 5, home_team_id: 11, away_team_id: 22, result,
  };
  const nodes = new Map([
    [5, { id: 5, next_node_id: 6, loser_next_node_id: null, state: { home_team_id: 11, away_team_id: 22, next_slot: 'home' } as Record<string, unknown> }],
    [6, { id: 6, next_node_id: null, loser_next_node_id: null, state: {} as Record<string, unknown> }],
  ]);
  const competition = {
    getLobby: vi.fn(async () => lobby),
    listLobbies: vi.fn(async () => [lobby]),
    listLobbiesByBracketNode: vi.fn(async () => [lobby]),
    getMatchByLobby: vi.fn(async () => match),
    ensureMatch: vi.fn(async () => match),
    listMatchScores: vi.fn(async () => []),
    patchLobby: vi.fn(async (_id: number, values: object) => Object.assign(lobby, values)),
    patchMatch: vi.fn(async (_id: number, values: object) => Object.assign(match, values)),
  };
  const brackets = {
    getNode: vi.fn(async (id: number) => nodes.get(id)),
    updateNodeState: vi.fn(async (id: number, state: Record<string, unknown>) => {
      const node = { ...nodes.get(id)!, state: { ...nodes.get(id)!.state, ...state } };
      nodes.set(id, node);
      return node;
    }),
  };
  return { lobby, match, nodes, competition, brackets };
}

describe('settleLobbyResult', () => {
  it('records the winner of a played match and moves it to the next node', async () => {
    const { competition, brackets, match, nodes } = setup(draft({ red: 2, blue: 1 }));
    const outcome = await settleLobbyResult(competition as never, brackets as never, vi.fn(), 1);
    expect(outcome.advanced).toBe(true);
    expect(nodes.get(5)!.state.winner_team_id).toBe(11);
    expect(nodes.get(6)!.state.home_team_id).toBe(11);
    expect(match).toMatchObject({ status: 'completed', winner_team_id: 11 });
    expect(match.result).toMatchObject({ home_score: 2, away_score: 1, draft: expect.anything() });
  });

  it('keeps home and away when the lobby swaps the sides', async () => {
    const { competition, brackets, match } = setup(draft({ red: 2, blue: 0 }), { red_team_id: 22, blue_team_id: 11 });
    await settleLobbyResult(competition as never, brackets as never, vi.fn(), 1);
    expect(match).toMatchObject({ winner_team_id: 22, result: { home_score: 0, away_score: 2 } });
  });

  it('leaves an unfinished match to staff', async () => {
    const { competition, brackets } = setup(draft({ red: 1, blue: 1 }));
    const outcome = await settleLobbyResult(competition as never, brackets as never, vi.fn(), 1);
    expect(outcome).toMatchObject({ advanced: false, waitingForWinner: true });
    expect(brackets.updateNodeState).not.toHaveBeenCalled();
  });
});

describe('forfeitLobby with a bracket', () => {
  it('advances the other team and keeps what the match already had', async () => {
    const { competition, brackets, match, nodes, lobby } = setup({ match_index: 4 });
    await forfeitLobby(competition as never, vi.fn(), 1, { side: 'home' }, undefined, brackets as never);
    expect(nodes.get(5)!.state).toMatchObject({ winner_team_id: 22, forfeit: true, forfeiting_side: 'home' });
    expect(nodes.get(6)!.state.home_team_id).toBe(22);
    expect(match).toMatchObject({ winner_team_id: 22, result: { match_index: 4, forfeit: true } });
    expect(lobby.status).toBe('forfeit');
  });
});

describe('propagatedState', () => {
  it('replaces the team of the same match instead of adding it twice', () => {
    const source = { id: 1, state: { home_team_id: 11, away_team_id: 22 } };
    const target = { id: 2, state: { home_team_id: 11 } };
    expect(propagatedState(source, target, 11)).toEqual({ home_team_id: 11 });
    expect(propagatedState(source, target, 22)).toEqual({ home_team_id: 22 });
  });
});
