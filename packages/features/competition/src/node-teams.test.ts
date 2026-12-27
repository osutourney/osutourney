import { describe, expect, it } from 'vitest';
import { lobbyNeedsTeams, nodeLobbyName } from './infrastructure/node-teams.js';

const teams = (home: number | null, away: number | null) => ({ home_team_id: home, away_team_id: away });

describe('lobbyNeedsTeams', () => {
  it('asks for the teams once the node knows them, and after a correction', () => {
    expect(lobbyNeedsTeams('scheduled', {}, teams(11, null))).toBe(true);
    expect(lobbyNeedsTeams('scheduled', teams(11, 22), teams(11, 33))).toBe(true);
    expect(lobbyNeedsTeams('scheduled', teams(11, 22), teams(11, 22))).toBe(false);
    expect(lobbyNeedsTeams('scheduled', {}, teams(null, null))).toBe(false);
  });

  it('keeps the teams that played a lobby that is over', () => {
    expect(lobbyNeedsTeams('closed', teams(11, 22), teams(11, 33))).toBe(false);
    expect(lobbyNeedsTeams('closed', {}, teams(11, 33))).toBe(true);
  });
});

describe('nodeLobbyName', () => {
  it('names the lobby after both teams, or after its own in an async pair', () => {
    const base = { round: 'Final', home: 'A', away: 'B' };
    expect(nodeLobbyName(base)).toBe('Final · A vs B');
    expect(nodeLobbyName({ ...base, side: 'away' })).toBe('Final · B');
  });
});
