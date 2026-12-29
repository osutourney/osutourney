import { describe, expect, it, vi } from 'vitest';
import {
  FakeBanchoIrcClient,
  createMatchRefereeOptionsSchema,
} from '@osutourney/autoreferee';
import type { BracketRepository, CompetitionRepository, OsuMatchFetcher } from '@osutourney/competition';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import type { Database } from '@osutourney/database';
import { createAutorefereeHost } from './autoreferee-host.js';

async function connectedFakeIrc() {
  const irc = new FakeBanchoIrcClient();
  await irc.connect();
  return irc;
}

type StubLobby = {
  id: string;
  edition_id: string;
  status: string;
  settings: Record<string, unknown>;
  externalId: string | null;
};

function stubDb(): Database {
  const chain = (result: unknown[] = []) => {
    const api: Record<string, unknown> = {};
    const self = () => api;
    api.from = self;
    api.innerJoin = self;
    api.leftJoin = self;
    api.where = self;
    api.limit = self;
    api.orderBy = self;
    api.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected);
    return api;
  };
  return { select: () => chain([]) } as unknown as Database;
}

function stubRepo(initial?: Partial<StubLobby>) {
  const lobby: StubLobby = {
    id: 'lobby-1',
    edition_id: 'ed-1',
    status: 'open',
    externalId: null,
    ...initial,
    settings: { ...(initial?.settings ?? {}) },
  };
  const match = {
    id: 'match-1',
    lobby_id: 'lobby-1',
    result: {
      draft: {
        mode: 'auto' as const,
        mpIds: [] as number[],
        score: { red: 0, blue: 0 },
        rules: {},
        phases: [],
        currentStep: 0,
        protects: [],
        bans: [],
        picks: [],
        status: 'idle' as const,
      },
    },
  };
  const repo = {
    getLobby: vi.fn(async () => lobby),
    listLobbies: vi.fn(async () => []),
    listLobbiesByBracketNode: vi.fn(async () => []),
    createLobby: vi.fn(),
    updateLobby: vi.fn(),
    deleteLobby: vi.fn(),
    patchLobby: vi.fn(async (_id: string, values: Record<string, unknown>) => Object.assign(lobby, values)),
    patchLobbySettings: vi.fn(async (_id: string, values: Record<string, unknown>) => {
      Object.assign(lobby.settings, values);
      return lobby;
    }),
    ensureMatch: vi.fn(async () => match),
    getMatch: vi.fn(async () => match),
    getMatchByLobby: vi.fn(async () => match),
    listMatches: vi.fn(async () => []),
    updateMatch: vi.fn(),
    patchMatch: vi.fn(async (_id: string, values: Record<string, unknown>) => Object.assign(match, values)),
    mergeMatchResult: vi.fn(async (_id: string, values: Record<string, unknown>) => {
      match.result = { ...match.result, ...values };
      return match;
    }),
    upsertTeamScore: vi.fn(),
    listTeamScores: vi.fn(async () => []),
    upsertMatchScore: vi.fn(),
    listMatchScores: vi.fn(async () => []),
    upsertPlayerScore: vi.fn(),
    getPlayerScore: vi.fn(),
    importPlayers: vi.fn(async () => [
      { player_id: 'p1', team_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', osu_id: '1' },
    ]),
    emitImportEvent: vi.fn(),
    createRefereeRelease: vi.fn(),
    updateRefereeRelease: vi.fn(),
    listRefereeReleases: vi.fn(async () => []),
  };
  return { repo: repo as unknown as CompetitionRepository, lobby, match, spies: repo };
}

function stubBrackets(state: Record<string, unknown> = {}): BracketRepository {
  const node = { id: 5, next_node_id: null, loser_next_node_id: null, state };
  return {
    getNode: vi.fn(async () => node),
    updateNodeState: vi.fn(async (_id: number, next: Record<string, unknown>) => Object.assign(node, { state: next })),
  } as unknown as BracketRepository;
}

function stubAffinity(): BanchoAffinityStore {
  return {
    bindMp: vi.fn(async () => undefined),
    releaseLobby: vi.fn(async () => undefined),
    claimLobby: vi.fn(),
    getOwner: vi.fn(),
    heartbeat: vi.fn(),
    listStaleAffinities: vi.fn(async () => []),
  } as unknown as BanchoAffinityStore;
}

const qualTimers = {
  joinSec: 1,
  warmupVoteSec: 1,
  warmupPickSec: 1,
  downloadReadySec: 30,
  downloadGraceSec: 1,
  draftActionSec: 1,
  rollChoiceSec: 1,
  abortGraceSec: 30,
  playerLagAbortSec: 1,
  abortReadySec: 1,
  qualCloseSec: 1,
  timeoutSec: 15,
};

describe('createAutorefereeHost FakeIRC + mock osu', () => {
  it('map_finished empty IRC → fetch → score.apply → next map', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: 'mp-test' },
      games: [{
        id: 1,
        beatmap_id: '2275555',
        scores: [{ user_id: '1', score: 850_000, mods: [] }],
      }],
    });
    const osuFetcher: OsuMatchFetcher = { getMatch };
    const { repo } = stubRepo();

    const host = await createAutorefereeHost({
      irc: await connectedFakeIrc(),
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      osuFetcher,
      maxConcurrent: 4,
    });

    const options = createMatchRefereeOptionsSchema.parse({
      lobbyName: 'E2E-HOST',
      rules: {
        format: 'qualifier',
        playersPerSide: 1,
        firstTo: 99,
        bestOf: 99,
        protectsPerTeam: 0,
        bansPerTeam: 0,
        timers: qualTimers,
      },
      invites: ['lehenna'],
      teams: { red: { name: 'Solo', players: [{ osuId: '1', username: 'lehenna' }] } },
      mappool: {
        slots: [
          { slot: 'NM1', beatmapId: '2275555', mods: [], freemod: false, unbannable: false, unprotectable: false, tiebreaker: false },
          { slot: 'HD2', beatmapId: '75930', mods: ['HD'], freemod: false, unbannable: false, unprotectable: false, tiebreaker: false },
        ],
      },
    });

    const match = await host.startMatch({ lobbyId: 'lobby-1', options });
    const irc = host.irc as FakeBanchoIrcClient;
    const channel = match.getState().channel!;
    const mpId = match.getState().mpId!;

    irc.setPlayerReady(channel, '1', true, 'lehenna', 1, 'red');
    await new Promise((r) => setTimeout(r, 1300));
    expect(irc.commands).toContain('!mp map 2275555');

    await irc.emitMatchFinished(channel, mpId, []);
    await new Promise((r) => setTimeout(r, 400));

    expect(getMatch).toHaveBeenCalled();
    expect(irc.commands).toContain('!mp map 75930');
    expect(match.getSnapshot().awaitingScoreApply).toBe(false);

    await host.close();
  }, 15_000);

  it('failover_resume skips lobbies without autoreferee enabled', async () => {
    const { repo, lobby } = stubRepo({ externalId: '5555', status: 'open', settings: { osuLobbyId: '5555' } });
    const host = await createAutorefereeHost({
      irc: await connectedFakeIrc(),
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      maxConcurrent: 4,
    });

    const result = await host.handleLobbyCommand({
      event_id: 'e0',
      type: 'failover_resume',
      lobby_id: lobby.id,
      payload: { reason: 'auto' },
    });

    expect(result).toMatchObject({ ok: true, resumed: false, reason: 'not_auto_or_closed' });
    expect(host.getMatch(lobby.id)).toBeFalsy();
    await host.close();
  }, 10_000);

  it('failover_resume reattaches existing MP without !mp make', async () => {
    const { repo, lobby } = stubRepo({
      externalId: '5555',
      status: 'open',
      settings: {
        // Only autoreferee lobbies are resumed after a failover.
        autorefereeEnabled: true,
        osuLobbyId: '5555',
        mp_url: 'https://osu.ppy.sh/mp/5555',
        autoref_snapshot: {
          phase: 'joining',
          score: { red: 0, blue: 0 },
          mapsPlayed: 0,
          qualReplayQueue: [],
        },
      },
    });

    const host = await createAutorefereeHost({
      irc: await connectedFakeIrc(),
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      maxConcurrent: 4,
    });

    const irc = host.irc as FakeBanchoIrcClient;
    const before = irc.commands.filter((c) => c.startsWith('!mp make')).length;

    const result = await host.handleLobbyCommand({
      event_id: 'e1',
      type: 'failover_resume',
      lobby_id: lobby.id,
      payload: { reason: 'auto' },
    });

    expect(result).toMatchObject({ ok: true, resumed: true, reattached: true });
    const afterMake = irc.commands.filter((c) => c.startsWith('!mp make')).length;
    expect(afterMake).toBe(before);

    const live = host.getMatch(lobby.id);
    expect(live?.getState().mpId).toBe('5555');
    expect(live?.getState().channel).toBe('#mp_5555');

    await host.close();
  }, 10_000);

  it('qual finished writes the lobby standings', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: 'mp-qual' },
      games: [{
        id: 1,
        beatmap_id: '2275555',
        scores: [{ user_id: '1', score: 900_000, mods: [] }],
      }],
    });
    const { repo, lobby, spies } = stubRepo({
      settings: {
        advancement: { type: 'top_n', topN: 1 },
      },
    });

    const host = await createAutorefereeHost({
      irc: await connectedFakeIrc(),
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      osuFetcher: { getMatch },
      maxConcurrent: 4,
    });

    const options = createMatchRefereeOptionsSchema.parse({
      lobbyName: 'E2E-QUAL-END',
      rules: {
        format: 'qualifier',
        playersPerSide: 1,
        firstTo: 99,
        bestOf: 99,
        protectsPerTeam: 0,
        bansPerTeam: 0,
        qualPoolRuns: 1,
        timers: { ...qualTimers, qualCloseSec: 1 },
      },
      invites: ['lehenna'],
      teams: {
        red: {
          name: 'Solo',
          seed: 1,
          players: [{ osuId: '1', username: 'lehenna' }],
        },
      },
      mappool: {
        slots: [
          { slot: 'NM1', beatmapId: '2275555', mods: [], freemod: false, unbannable: false, unprotectable: false, tiebreaker: false },
        ],
      },
    });

    const match = await host.startMatch({ lobbyId: 'lobby-1', options });
    const irc = host.irc as FakeBanchoIrcClient;
    const channel = match.getState().channel!;
    const mpId = match.getState().mpId!;

    irc.setPlayerReady(channel, '1', true, 'lehenna', 1, 'red');
    await new Promise((r) => setTimeout(r, 1300));
    await irc.emitMatchFinished(channel, mpId, []);
    // score.apply + qual close + finished
    await new Promise((r) => setTimeout(r, 2500));

    expect(spies.patchLobbySettings).toHaveBeenCalled();
    expect(lobby.settings.standings).toHaveLength(1);
    // Who advances is decided by the whole round, never by one lobby.
    expect(lobby.settings.advanced_team_ids).toBeUndefined();
    expect(lobby.status).toBe('finished');

    await host.close();
  }, 20_000);

  it('team_match: two teams, one map, score.apply updates draft score', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: 'mp-team' },
      games: [{
        id: 1,
        beatmap_id: '100',
        scores: [
          { user_id: '10', score: 900_000, mods: [] },
          { user_id: '20', score: 700_000, mods: [] },
        ],
      }],
    });
    const { repo, match: matchRow } = stubRepo();
    const host = await createAutorefereeHost({
      irc: await connectedFakeIrc(),
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      osuFetcher: { getMatch },
      maxConcurrent: 4,
    });

    const options = createMatchRefereeOptionsSchema.parse({
      lobbyName: 'E2E-TEAM',
      rules: {
        format: 'team_match',
        playersPerSide: 1,
        firstTo: 1,
        bestOf: 1,
        protectsPerTeam: 0,
        bansPerTeam: 0,
        timers: { ...qualTimers, joinSec: 1, rollChoiceSec: 2, draftActionSec: 2 },
      },
      captains: { redOsuId: '10', blueOsuId: '20' },
      teams: {
        red: { name: 'Red', players: [{ osuId: '10', username: 'RedCap', isCaptain: true }] },
        blue: { name: 'Blue', players: [{ osuId: '20', username: 'BlueCap', isCaptain: true }] },
      },
      mappool: {
        slots: [
          { slot: 'NM1', beatmapId: '100', mods: [], freemod: false, unbannable: false, unprotectable: false, tiebreaker: false },
          { slot: 'NM2', beatmapId: '200', mods: [], freemod: false, unbannable: false, unprotectable: false, tiebreaker: false },
        ],
      },
    });

    const live = await host.startMatch({ lobbyId: 'lobby-1', options });
    const irc = host.irc as FakeBanchoIrcClient;
    const channel = live.getState().channel!;
    const mpId = live.getState().mpId!;

    irc.setPlayerReady(channel, '10', true, 'RedCap', 1, 'red');
    irc.setPlayerReady(channel, '20', true, 'BlueCap', 2, 'blue');
    await new Promise((r) => setTimeout(r, 1300));

    await irc.emitChat(channel, 'RedCap', '!no');
    await irc.emitChat(channel, 'BlueCap', '!no');
    await new Promise((r) => setTimeout(r, 400));

    await irc.emitChat(channel, 'BanchoBot', 'RedCap rolled 50 point(s)');
    await irc.emitChat(channel, 'BanchoBot', 'BlueCap rolled 10 point(s)');
    await new Promise((r) => setTimeout(r, 500));

    await irc.emitChat(channel, 'RedCap', '!pick NM1');
    await new Promise((r) => setTimeout(r, 800));
    expect(irc.commands).toContain('!mp map 100');

    irc.setPlayerReady(channel, '10', true, 'RedCap', 1, 'red');
    irc.setPlayerReady(channel, '20', true, 'BlueCap', 2, 'blue');
    await irc.emitChat(channel, 'BanchoBot', 'All players are ready');
    await new Promise((r) => setTimeout(r, 200));

    await irc.emitMatchFinished(channel, mpId, []);
    await new Promise((r) => setTimeout(r, 800));

    expect(getMatch).toHaveBeenCalled();
    const snap = live.getSnapshot() as { score: { red: number; blue: number }; awaitingScoreApply?: boolean };
    expect(snap.score.red + snap.score.blue).toBeGreaterThanOrEqual(1);
    expect(snap.awaitingScoreApply).toBe(false);
    const draftScore = (matchRow.result as { draft?: { score?: { red: number; blue: number } } }).draft?.score;
    expect((draftScore?.red ?? 0) + (draftScore?.blue ?? 0)).toBeGreaterThanOrEqual(1);

    await host.close();
  }, 30_000);
});

describe('places and hand over', () => {
  const lobbyId = 9;
  const qualifier = () => createMatchRefereeOptionsSchema.parse({
    lobbyName: 'Q',
    rules: { format: 'qualifier', playersPerSide: 1, firstTo: 9, bestOf: 9, timers: { ...qualTimers, joinSec: 60 } },
    mappool: { slots: [{ slot: 'NM1', beatmapId: '1', mods: [] }] },
  });

  async function brokerHost(irc: FakeBanchoIrcClient) {
    const affinity = stubAffinity();
    const onRelease = vi.fn(async () => undefined);
    const { repo } = stubRepo({ settings: { autorefereeEnabled: true } });
    const host = await createAutorefereeHost({
      resolveIrc: async () => irc,
      onRelease,
      accountId: 'fallback',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity,
      maxConcurrent: 1,
    });
    return { host, affinity, onRelease };
  }

  it('frees the place of the edition account when the referee stops', async () => {
    const { host, affinity, onRelease } = await brokerHost(await connectedFakeIrc());
    const command = { event_id: 'e', lobby_id: lobbyId, accountKey: 'edition:7', payload: {} };
    await host.startMatch({ lobbyId, options: qualifier(), accountKey: 'edition:7' });
    await host.handleLobbyCommand({ ...command, type: 'stop_auto_ref' });
    expect(affinity.releaseLobby).toHaveBeenCalledWith(lobbyId, 'edition:7', expect.any(String));
    expect(onRelease).toHaveBeenCalledWith('edition:7', lobbyId);
    await host.startMatch({ lobbyId: 10, options: qualifier(), accountKey: 'edition:7' });
    expect(host.liveLobbyCount()).toBe(1);
    await host.close();
  });

  it('keeps no trace of a room that could not be opened', async () => {
    const irc = await connectedFakeIrc();
    const { host, affinity } = await brokerHost(irc);
    const create = vi.spyOn(irc, 'createMultiLobby').mockRejectedValueOnce(new Error('create_lobby_timeout'));
    const start = () => host.startMatch({ lobbyId, options: qualifier(), accountKey: 'edition:7' });
    await expect(start()).rejects.toThrow('create_lobby_timeout');
    expect(host.liveLobbyCount()).toBe(0);
    expect(affinity.releaseLobby).toHaveBeenCalled();
    const [first, second] = await Promise.all([start(), start()]);
    expect(first).toBe(second);
    expect(create).toHaveBeenCalledTimes(2);
    await host.close();
  });

  it('a single order does not keep the connection', async () => {
    const { host, affinity, onRelease } = await brokerHost(await connectedFakeIrc());
    await host.handleLobbyCommand({
      event_id: 'e', type: 'invite_player', lobby_id: lobbyId, accountKey: 'edition:7', payload: { externalId: '5', osuId: '1' },
    });
    expect(onRelease).toHaveBeenCalledWith('edition:7', lobbyId);
    expect(affinity.releaseLobby).not.toHaveBeenCalled();
    await host.close();
  });

  it('leaves the rooms open when the worker stops', async () => {
    const irc = await connectedFakeIrc();
    const { host } = await brokerHost(irc);
    await host.startMatch({ lobbyId, options: qualifier(), accountKey: 'edition:7' });
    expect(await host.close()).toEqual([lobbyId]);
    expect(irc.commands).not.toContain('!mp close');
  });
});

describe('handing the room over', () => {
  const room = () => stubRepo({
    externalId: '5555',
    settings: {
      autorefereeEnabled: true,
      autoref_snapshot: { phase: 'joining', score: { red: 0, blue: 0 }, mapsPlayed: 0, qualReplayQueue: [] },
    },
  });

  async function hostFor(repo: CompetitionRepository, ended: string | null = null) {
    const irc = await connectedFakeIrc();
    const alertStaff = vi.fn(async () => undefined);
    const host = await createAutorefereeHost({
      irc,
      accountId: 'acct',
      db: stubDb(),
      repo,
      brackets: stubBrackets(),
      audit: vi.fn(async () => undefined),
      affinity: stubAffinity(),
      osuFetcher: { getMatch: vi.fn(async () => ({ match: { id: 5555, end_time: ended }, events: [] })) },
      alertStaff,
    });
    return { host, irc, alertStaff };
  }

  const start = (lobby_id: string | number) => ({
    event_id: 'e1', type: 'start_auto_ref' as const, lobby_id: lobby_id as number, payload: {},
  });

  it('goes back to the same room when it is turned on again', async () => {
    const { repo, lobby } = room();
    const { host } = await hostFor(repo);
    await host.handleLobbyCommand(start(lobby.id));
    expect(host.getMatch(lobby.id as unknown as number)?.getState().mpId).toBe('5555');
    await host.close();
  }, 10_000);

  it('opens a new room when Bancho already closed the old one', async () => {
    const { repo, lobby } = room();
    const { host } = await hostFor(repo, '2026-01-01T00:00:00Z');
    await host.handleLobbyCommand(start(lobby.id));
    expect(host.getMatch(lobby.id as unknown as number)?.getState().mpId).not.toBe('5555');
    await host.close();
  }, 10_000);

  it('calls the staff on !panic and resumes when the bot is turned on again', async () => {
    const { repo, lobby } = room();
    const { host, alertStaff } = await hostFor(repo);
    await host.handleLobbyCommand(start(lobby.id));
    await host.dispatch(lobby.id as unknown as number, { type: 'panic', by: 'ref' });
    await vi.waitFor(() => expect(alertStaff).toHaveBeenCalledWith(lobby.id, 'ref'));
    expect(lobby.settings.autoref_panic).toMatchObject({ by: 'ref' });
    await host.handleLobbyCommand(start(lobby.id));
    await vi.waitFor(() => expect(lobby.settings.autoref_panic).toBeNull());
    await host.close();
  }, 10_000);
});
