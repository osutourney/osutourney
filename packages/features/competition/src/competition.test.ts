import { describe, expect, it, vi } from 'vitest';
import { advanceBracketNode, forfeitBracketNode } from './application/rounds-brackets.js';
import {
  assertBanchoInvite, closeLobbyAndAdvance, forfeitLobby, joinLobbyStaff, leaveLobbyStaff,
} from './application/lobbies.js';
import { importOsuScores, resolveImportPayload } from './application/import-osu-scores.js';
import { mapOsuClientMatchToPayload } from './application/map-osu-match.js';
import {
  applyQualifierAdvancement,
  shouldAutoApplyAdvancement,
} from './application/apply-qualifier-advancement.js';
import {
  assertNotScreened, canAdvanceDualLobbyGroup, lobbyStaffPatch, resolveForfeitWinner,
} from './domain/index.js';

describe('resolveForfeitWinner', () => {
  it('awards the opposite side of the forfeiting team', () => {
    expect(resolveForfeitWinner(11, 22, 'home')).toBe(22);
    expect(resolveForfeitWinner(11, 22, 'away')).toBe(11);
  });

  it('requires both teams', () => {
    expect(() => resolveForfeitWinner(undefined, 22, 'home')).toThrow(/Both teams/);
  });
});

describe('lobbyStaffPatch', () => {
  it('assigns a singular role and replaces the ids array', () => {
    expect(lobbyStaffPatch({ referee_ids: [1, 2] }, 'referee', 3, 'assign')).toEqual({
      referee_id: 3,
      referee_ids: [3],
    });
  });

  it('joins and leaves without losing other assignees', () => {
    const joined = lobbyStaffPatch({ referee_id: 1, referee_ids: [1] }, 'referee', 2, 'join');
    expect(joined).toEqual({ referee_id: 1, referee_ids: [1, 2] });
    expect(lobbyStaffPatch(joined, 'referee', 1, 'leave')).toEqual({
      referee_id: 2,
      referee_ids: [2],
    });
  });

  it('clears a role slot', () => {
    expect(lobbyStaffPatch({ streamer_id: 9, streamer_ids: [9] }, 'streamer', 9, 'clear')).toEqual({
      streamer_id: null,
      streamer_ids: [],
    });
  });
});

describe('advanceBracketNode', () => {
  it('sets the winner and propagates it to the next node', async () => {
    const source = {
      id: 1, next_node_id: 2, loser_next_node_id: null,
      state: { home_team_id: 11, away_team_id: 22, next_slot: 'away' },
    };
    const target = { id: 2, next_node_id: null, loser_next_node_id: null, state: { home_team_id: 33 } };
    const repo = {
      getNode: vi.fn(async (id: number) => id === 1 ? source : target),
      updateNodeState: vi.fn(async (id: number, state: Record<string, unknown>) => ({ id, state })),
    };
    const audit = vi.fn();

    await advanceBracketNode(repo as never, audit, 1, 11);

    expect(repo.updateNodeState).toHaveBeenNthCalledWith(1, 1, expect.objectContaining({ winner_team_id: 11 }));
    expect(repo.updateNodeState).toHaveBeenNthCalledWith(2, 2, {
      home_team_id: 33, away_team_id: 11,
    });
    expect(audit).toHaveBeenCalledOnce();
  });
});

describe('forfeitBracketNode', () => {
  it('resolves the winner from the forfeiting side and advances', async () => {
    const source = {
      id: 1, next_node_id: 2, loser_next_node_id: null,
      state: { home_team_id: 11, away_team_id: 22, next_slot: 'home' } as Record<string, unknown>,
    };
    const target = {
      id: 2, next_node_id: null, loser_next_node_id: null,
      state: {} as Record<string, unknown>,
    };
    const states = new Map<number, Record<string, unknown>>([[1, source.state], [2, target.state]]);
    const repo = {
      getNode: vi.fn(async (id: number) => {
        const base = id === 1 ? source : target;
        return { ...base, state: { ...states.get(id)! } };
      }),
      updateNodeState: vi.fn(async (id: number, state: Record<string, unknown>) => {
        states.set(id, state);
        return { id, state };
      }),
    };

    await forfeitBracketNode(repo as never, vi.fn(), 1, 'home');

    expect(states.get(1)).toEqual(expect.objectContaining({
      winner_team_id: 22, forfeit: true, forfeiting_side: 'home',
    }));
    expect(states.get(2)).toEqual({ home_team_id: 22 });
  });
});

describe('forfeitLobby', () => {
  it('accepts an explicit winner or resolves it from match sides', async () => {
    const matchId = 100;
    const repo = {
      getMatchByLobby: vi.fn().mockResolvedValue({
        id: matchId, home_team_id: 11, away_team_id: 22,
      }),
      ensureMatch: vi.fn().mockResolvedValue({
        id: matchId, home_team_id: 11, away_team_id: 22,
      }),
      patchLobby: vi.fn(),
      patchMatch: vi.fn().mockImplementation(async (_id, values) => ({ id: matchId, ...values })),
    };
    const audit = vi.fn();

    await forfeitLobby(repo as never, audit, 10, { side: 'away' });

    expect(repo.patchMatch).toHaveBeenCalledWith(matchId, expect.objectContaining({
      winner_team_id: 11,
      result: expect.objectContaining({ forfeit: true, side: 'away' }),
    }));
  });
});

describe('lobby staff join/leave', () => {
  it('merges staff ids through the repository settings patch', async () => {
    const repo = {
      getLobby: vi.fn().mockResolvedValue({
        id: 10, settings: { referee_id: 1, referee_ids: [1] },
      }),
      patchLobbySettings: vi.fn().mockImplementation(async (id, values) => ({ id, settings: values })),
    };
    const audit = vi.fn();

    await joinLobbyStaff(repo as never, audit, 10, 'referee', 2);
    expect(repo.patchLobbySettings).toHaveBeenCalledWith(10, {
      referee_id: 1, referee_ids: [1, 2],
    });

    repo.getLobby.mockResolvedValue({
      id: 10, settings: { referee_id: 1, referee_ids: [1, 2] },
    });
    await leaveLobbyStaff(repo as never, audit, 10, 'referee', 1);
    expect(repo.patchLobbySettings).toHaveBeenLastCalledWith(10, {
      referee_id: 2, referee_ids: [2],
    });
  });
});

describe('canAdvanceDualLobbyGroup', () => {
  it('blocks advance until both paired lobbies are closed', () => {
    const lobbies = [
      { id: 1, status: 'closed', settings: { dualLobbyGroup: 'g1' } },
      { id: 2, status: 'scheduled', settings: { dualLobbyGroup: 'g1' } },
    ];
    expect(canAdvanceDualLobbyGroup(lobbies, 1)).toEqual({
      ok: false, waitingFor: [2], group: 'g1',
    });
    lobbies[1]!.status = 'closed';
    expect(canAdvanceDualLobbyGroup(lobbies, 1).ok).toBe(true);
  });

  it('gates Nest async home/away siblings on the same bracket node', () => {
    const node = 5;
    const lobbies = [
      { id: 11, status: 'closed', settings: { mode: 'async', playing_side: 'home', bracket_node_id: node } },
      { id: 22, status: 'scheduled', settings: { mode: 'async', playing_side: 'away', bracket_node_id: node } },
    ];
    expect(canAdvanceDualLobbyGroup(lobbies, 11)).toEqual(expect.objectContaining({
      ok: false, waitingForAsync: true, waitingFor: [22],
    }));
    lobbies[1]!.status = 'closed';
    expect(canAdvanceDualLobbyGroup(lobbies, 11).ok).toBe(true);
  });
});

describe('closeLobbyAndAdvance', () => {
  it('closes without advancing while dual-lobby peers remain open', async () => {
    const editionId = 3;
    const nodeId = 5;
    const competition = {
      getLobby: vi.fn().mockResolvedValue({
        id: 1, edition_id: editionId, status: 'scheduled',
        settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId },
      }),
      patchLobby: vi.fn().mockResolvedValue({ id: 1, status: 'closed' }),
      patchLobbySettings: vi.fn(),
      listLobbies: vi.fn().mockResolvedValue([
        { id: 1, status: 'closed', settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId } },
        { id: 2, status: 'scheduled', settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId } },
      ]),
      getMatchByLobby: vi.fn(),
    };
    const brackets = { getNode: vi.fn(), updateNodeState: vi.fn() };
    const audit = vi.fn();

    const result = await closeLobbyAndAdvance(
      competition as never, brackets as never, audit, 1,
    );

    expect(result).toEqual(expect.objectContaining({
      advanced: false, waitingForLobbies: [2], dualLobbyGroup: 'g1',
    }));
    expect(brackets.getNode).not.toHaveBeenCalled();
  });

  it('advances the bracket node when dual-lobby peers are closed and a winner exists', async () => {
    const editionId = 3;
    const nodeId = 5;
    const competition = {
      getLobby: vi.fn().mockResolvedValue({
        id: 1, edition_id: editionId, status: 'scheduled',
        settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId },
      }),
      patchLobby: vi.fn().mockResolvedValue({ id: 1, status: 'closed' }),
      patchLobbySettings: vi.fn(),
      listLobbies: vi.fn().mockResolvedValue([
        { id: 1, status: 'closed', settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId } },
        { id: 2, status: 'closed', settings: { dualLobbyGroup: 'g1', bracket_node_id: nodeId } },
      ]),
      getMatchByLobby: vi.fn().mockResolvedValue({ id: 100 }),
    };
    const source = {
      id: nodeId, next_node_id: null, loser_next_node_id: null,
      state: { winner_team_id: 11, home_team_id: 11, away_team_id: 22 },
    };
    const brackets = {
      getNode: vi.fn().mockResolvedValue(source),
      updateNodeState: vi.fn().mockImplementation(async (id, state) => ({ id, state })),
    };
    const audit = vi.fn();

    const result = await closeLobbyAndAdvance(
      competition as never, brackets as never, audit, 1,
    );

    expect(result.advanced).toBe(true);
    expect(brackets.updateNodeState).toHaveBeenCalledWith(
      nodeId, expect.objectContaining({ winner_team_id: 11 }),
    );
  });
});

describe('mapOsuClientMatchToPayload', () => {
  it('maps osu! client events into normalized games', () => {
    const mapped = mapOsuClientMatchToPayload({
      match: { id: 42 },
      events: [{
        game: {
          id: 7,
          beatmap_id: 1001,
          scores: [
            { user_id: 10, score: 500, accuracy: 0.99, match: { team: 'blue', pass: true } },
            { user_id: 20, total_score: 400, match: { team: 2, pass: true } },
          ],
        },
      }],
    });
    expect(mapped.match.id).toBe('42');
    expect(mapped.games).toHaveLength(1);
    expect(mapped.games[0]?.scores).toEqual([
      expect.objectContaining({ user_id: '10', score: 500 }),
      expect.objectContaining({ user_id: '20', score: 400 }),
    ]);
  });
});

describe('resolveImportPayload', () => {
  it('link-only resolves osuMatchId without a fetcher', async () => {
    const result = await resolveImportPayload({ osuMatchId: '12345', linkOnly: true });
    expect(result.payload).toEqual({ match: { id: '12345' }, games: [] });
    expect(result.linked).toEqual(expect.objectContaining({
      osuLobbyId: '12345',
      osuLobbyUrl: 'https://osu.ppy.sh/matches/12345',
    }));
  });

  it('maps raw events payloads through the client mapper', async () => {
    const result = await resolveImportPayload({
      match: { id: 9 },
      events: [{
        game: {
          id: 1,
          beatmap_id: 1001,
          scores: [{ user_id: 1, score: 10 }],
        },
      }],
    });
    expect(result.payload.match.id).toBe('9');
    expect(result.payload.games).toHaveLength(1);
    expect(result.payload.games[0]?.scores).toEqual([
      expect.objectContaining({ user_id: '1', score: 10 }),
    ]);
  });
});

describe('assertBanchoInvite', () => {
  it('rejects screened players and stubs bancho when unavailable', async () => {
    expect(() => assertNotScreened({ status: 'screened' })).toThrow(/screened/);
    const repo = {
      getLobby: vi.fn().mockResolvedValue({ id: 'lobby', externalId: 'mp', edition_id: crypto.randomUUID() }),
    };
    const screening = {
      getPlayer: vi.fn().mockResolvedValue({ id: 'p1', status: 'registered' }),
    };
    const audit = vi.fn();
    const result = await assertBanchoInvite(repo as never, screening, audit, 'lobby', 'p1');
    expect(result).toEqual(expect.objectContaining({
      ok: true, bancho: expect.objectContaining({ stub: true }),
    }));
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'lobby.bancho-invite' }));
  });
});

describe('importOsuScores', () => {
  it('aggregates player scores into team totals', async () => {
    const teamScores: Array<Record<string, unknown>> = [];
    const repo = {
      getLobby: vi.fn().mockResolvedValue({
        id: 10,
        edition_id: 3,
        settings: { skip_mod_multipliers: true },
      }),
      ensureMatch: vi.fn().mockResolvedValue({ id: 100 }),
      patchLobby: vi.fn(),
      importPlayers: vi.fn().mockResolvedValue([
        { player_id: 101, team_id: 11, osu_id: '10' },
        { player_id: 102, team_id: 22, osu_id: '20' },
      ]),
      upsertMatchScore: vi.fn().mockImplementation(async () => ({ id: 200 })),
      upsertPlayerScore: vi.fn(),
      upsertTeamScore: vi.fn().mockImplementation(async (input) => { teamScores.push(input); }),
      emitImportEvent: vi.fn(),
    };
    const [first, second] = await repo.importPlayers();

    const result = await importOsuScores(repo as never, vi.fn(), 10, {
      match: { id: 99 },
      games: [
        { id: 1, scores: [{ user_id: 10, score: 100 }, { user_id: 20, score: 80 }] },
        { id: 2, scores: [{ user_id: 10, score: 50 }, { user_id: 20, score: 120 }] },
      ],
    });

    expect(result.teamTotals).toEqual({ [first.team_id]: 150, [second.team_id]: 200 });
    expect(teamScores).toEqual(expect.arrayContaining([
      expect.objectContaining({ team_id: first.team_id, score: 150, won: false }),
      expect.objectContaining({ team_id: second.team_id, score: 200, won: true }),
    ]));
    expect(repo.emitImportEvent).toHaveBeenCalledOnce();
  });

  it('applies mod multipliers on import (staff patch later is separate)', async () => {
    const playerScores: Array<Record<string, unknown>> = [];
    const teamId = 11;
    const repo = {
      getLobby: vi.fn().mockResolvedValue({
        id: 10,
        edition_id: 3,
        settings: { modMultipliers: { HD: 1.06, HR: 1.12 } },
      }),
      ensureMatch: vi.fn().mockResolvedValue({ id: 100 }),
      patchLobby: vi.fn(),
      importPlayers: vi.fn().mockResolvedValue([
        { player_id: 101, team_id: teamId, osu_id: '10' },
      ]),
      upsertMatchScore: vi.fn().mockImplementation(async () => ({ id: 200 })),
      upsertPlayerScore: vi.fn().mockImplementation(async (input) => { playerScores.push(input); }),
      upsertTeamScore: vi.fn(),
      emitImportEvent: vi.fn(),
    };

    await importOsuScores(repo as never, vi.fn(), 10, {
      match: { id: 1 },
      games: [
        { id: 1, scores: [{ user_id: 10, score: 1_000_000, mods: ['HD', 'HR'] }] },
      ],
    });

    expect(playerScores[0]?.score).toBe(Math.round(1_000_000 * 1.06 * 1.12));
  });
});

describe('rankQualifierStandings', () => {
  it('orders by score DESC then seed ASC and marks top_n', async () => {
    const { rankQualifierStandings } = await import('./domain/qualifier-standings.js');
    const ranked = rankQualifierStandings(
      [
        { osuId: 'a', score: 100, seed: 2 },
        { osuId: 'b', score: 100, seed: 1 },
        { osuId: 'c', score: 50, seed: 3 },
      ],
      { topN: 2 },
    );
    expect(ranked.map((r) => r.osuId)).toEqual(['b', 'a', 'c']);
    expect(ranked.filter((r) => r.advances).map((r) => r.osuId)).toEqual(['b', 'a']);
  });
});

describe('shouldAutoApplyAdvancement', () => {
  it('waits for delay; 0 means apply as soon as the lobby has finished', () => {
    const ended = new Date('2026-01-01T00:00:00.000Z');
    const base = {
      id: 'l1',
      status: 'finished',
      endedAt: ended,
      settings: {
        advanced_team_ids: ['t1'],
        advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 3600 },
        advancement_target: { bracket_id: '11111111-1111-1111-1111-111111111111' },
      },
    };
    expect(shouldAutoApplyAdvancement(base, new Date('2026-01-01T00:30:00.000Z'))).toBe(false);
    expect(shouldAutoApplyAdvancement(base, new Date('2026-01-01T01:01:00.000Z'))).toBe(true);
    expect(shouldAutoApplyAdvancement({
      ...base,
      settings: { ...base.settings, advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 0 } },
    }, new Date('2026-01-01T00:00:00.000Z'))).toBe(true);
  });
});

describe('applyQualifierAdvancement', () => {
  it('seeds empty bracket nodes by standing rank and is idempotent', async () => {
    const lobbyId = 1;
    const bracketId = 7;
    const teamA = 11;
    const teamB = 22;
    const nodeId = 9;
    const node1 = {
      id: nodeId,
      index: 0,
      state: {},
    };
    const settings: Record<string, unknown> = {
      advanced_team_ids: [teamB, teamA],
      standings: [
        { teamId: teamA, rank: 1 },
        { teamId: teamB, rank: 2 },
      ],
      advancement: { type: 'top_n', topN: 2 },
      advancement_target: { bracket_id: bracketId },
    };
    const competition = {
      getLobby: vi.fn().mockResolvedValue({
        id: lobbyId,
        status: 'finished',
        edition_id: 3,
        settings,
      }),
      patchLobbySettings: vi.fn(async (id: number, values: Record<string, unknown>) => {
        Object.assign(settings, values);
        return { id, settings };
      }),
    };
    const brackets = {
      get: vi.fn().mockResolvedValue({ id: bracketId }),
      listNodesByBracket: vi.fn().mockResolvedValue([node1]),
      updateNodeState: vi.fn(async (id: number, state: Record<string, unknown>) => {
        node1.state = state;
        return { ...node1, id, state };
      }),
    };
    const audit = vi.fn();

    await applyQualifierAdvancement(competition as never, brackets as never, audit, lobbyId);
    expect(brackets.updateNodeState).toHaveBeenCalledWith(nodeId, {
      home_team_id: teamA,
      away_team_id: teamB,
    });
    expect(settings.advancement_applied_at).toBeTruthy();

    await applyQualifierAdvancement(competition as never, brackets as never, audit, lobbyId);
    expect(brackets.updateNodeState).toHaveBeenCalledTimes(1);
  });
});

