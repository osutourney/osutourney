import { describe, expect, it, vi } from 'vitest';
import type { BracketRepository, CompetitionRepository } from '../domain/index.js';
import { lobbyStaffPatch } from '../domain/index.js';
import { setMatchTeams } from './match-teams.js';

function setup(match: Record<string, unknown>, lobbySettings: Record<string, unknown> = {}) {
  const repo = {
    getMatch: vi.fn(async () => ({ id: 1, edition_id: 9, lobby_id: 4, status: 'scheduled', ...match })),
    getLobby: vi.fn(async () => ({ id: 4, externalId: '123', settings: lobbySettings })),
    patchLobbySettings: vi.fn(),
    patchMatch: vi.fn(async (_id: number, values: unknown) => values),
  };
  const brackets = { updateNodeState: vi.fn() };
  const run = (home: number | null, away: number | null) => setMatchTeams(
    repo as unknown as CompetitionRepository, brackets as unknown as BracketRepository, vi.fn(), 1,
    { home_team_id: home, away_team_id: away }, async () => [10, 11, 12],
  );
  return { repo, brackets, run };
}

describe('setMatchTeams', () => {
  it('changes the match, its lobby and its bracket node', async () => {
    const { repo, brackets, run } = setup({ bracket_node_id: 7 });
    await run(10, 12);
    expect(brackets.updateNodeState).toHaveBeenCalledWith(7, { home_team_id: 10, away_team_id: 12 });
    expect(repo.patchLobbySettings).toHaveBeenCalledWith(4, {
      home_team_id: 10, away_team_id: 12, red_team_id: null, blue_team_id: null,
    });
    expect(repo.patchMatch).toHaveBeenCalledWith(1, { home_team_id: 10, away_team_id: 12 });
  });

  it('refuses a decided match, a repeated team and a team of elsewhere', async () => {
    await expect(setup({ winner_team_id: 10 }).run(10, 11)).rejects.toThrow('already decided');
    await expect(setup({}).run(10, 10)).rejects.toThrow('against itself');
    await expect(setup({}).run(10, 99)).rejects.toThrow('does not play');
  });

  it('refuses while the Autoreferee runs the room', async () => {
    await expect(setup({}, { autorefereeEnabled: true }).run(10, 11)).rejects.toThrow('Autoreferee');
  });
});

describe('lobbyStaffPatch', () => {
  const current = { referee_ids: [1, 2] };

  it('keeps who is there as the main one and adds substitutes after', () => {
    expect(lobbyStaffPatch(current, 'referee', 3, 'assign')).toEqual({ referee_id: 1, referee_ids: [1, 2, 3] });
  });

  it('makes a substitute the main one', () => {
    expect(lobbyStaffPatch(current, 'referee', 2, 'primary')).toEqual({ referee_id: 2, referee_ids: [2, 1] });
  });
});
