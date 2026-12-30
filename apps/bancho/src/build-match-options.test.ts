import { describe, expect, it, vi } from 'vitest';
import type { CompetitionRepository } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { buildMatchRefereeOptions } from './build-match-options.js';

/**
 * The resolver queries editions, lobby round, bracket node, node round and
 * beatmaps in that order. Returning a queue keeps the test free of a real DB.
 */
function stubDb(results: unknown[][]): Database {
  let cursor = 0;
  return {
    select: () => {
      const rows = results[cursor++] ?? [];
      const api: Record<string, unknown> = {};
      const self = () => api;
      api.from = self;
      api.innerJoin = self;
      api.leftJoin = self;
      api.where = self;
      api.limit = self;
      api.orderBy = self;
      api.then = (resolve: (value: unknown[]) => unknown, reject?: (error: unknown) => unknown) =>
        Promise.resolve(rows).then(resolve, reject);
      return api;
    },
  } as unknown as Database;
}

function stubRepo(options: {
  bracketNodeId?: number;
  draftMappoolId?: number;
  lobbyMappoolId?: number;
} = {}) {
  const lobby = {
    id: 1,
    edition_id: 1,
    round_id: 10,
    settings: options.lobbyMappoolId
      ? { mappool_id: options.lobbyMappoolId }
      : {} as Record<string, unknown>,
  };
  const match = {
    id: 1,
    lobby_id: 1,
    bracket_node_id: options.bracketNodeId,
    result: options.draftMappoolId
      ? { draft: { mappool_id: options.draftMappoolId } }
      : {},
  };
  const patchLobbySettings = vi.fn(async () => lobby);
  const repo = {
    getLobby: vi.fn(async () => lobby),
    getMatchByLobby: vi.fn(async () => match),
    patchLobbySettings,
  };
  return {
    repo: repo as unknown as CompetitionRepository,
    lobby,
    match,
    patchLobbySettings,
  };
}

const editionRow = [{ shortName: 'ED', settings: { match_rules: {} }, tournament_id: 1 }];
const tournamentRow = [{ shortName: 'OT' }];

async function resolvedMappool(options: {
  results: unknown[][];
  bracketNodeId?: number;
  draftMappoolId?: number;
  lobbyMappoolId?: number;
  payloadMappoolId?: number;
}) {
  const { repo, lobby, patchLobbySettings } = stubRepo(options);
  await buildMatchRefereeOptions({
    db: stubDb(options.results),
    repo,
    lobbyId: lobby.id,
    payload: options.payloadMappoolId
      ? { mappool_id: options.payloadMappoolId }
      : undefined,
  });
  const calls = patchLobbySettings.mock.calls;
  const last = calls[calls.length - 1];
  return (last?.[1] as { mappool_id?: number }).mappool_id;
}

describe('buildMatchRefereeOptions mappool precedence', () => {
  it('prefers the explicit payload over the draft and bracket node', async () => {
    const value = await resolvedMappool({
      results: [
        editionRow,
        tournamentRow,
        [{ id: 10, settings: { mappool_id: 103 } }],
        [{ id: 99, round_id: 20 }],
        [{ id: 20, settings: { mappool_id: 102 } }],
        [],
      ],
      bracketNodeId: 99,
      draftMappoolId: 101,
      payloadMappoolId: 100,
    });
    expect(value).toBe(100);
  });

  it('prefers a draft mappool over the bracket node round', async () => {
    const value = await resolvedMappool({
      results: [
        editionRow,
        tournamentRow,
        [{ id: 10, settings: { mappool_id: 103 } }],
        [{ id: 99, round_id: 20 }],
        [{ id: 20, settings: { mappool_id: 102 } }],
        [],
      ],
      bracketNodeId: 99,
      draftMappoolId: 101,
    });
    expect(value).toBe(101);
  });

  it('uses the bracket node round over a stale lobby round', async () => {
    const value = await resolvedMappool({
      results: [
        editionRow,
        tournamentRow,
        [{ id: 10, settings: { mappool_id: 103 } }],
        [{ id: 99, round_id: 20 }],
        [{ id: 20, settings: { mappool_id: 102 } }],
        [],
      ],
      bracketNodeId: 99,
    });
    expect(value).toBe(102);
  });

  it('falls back to the lobby round when there is no bracket node', async () => {
    const value = await resolvedMappool({
      results: [
        editionRow,
        tournamentRow,
        [{ id: 10, settings: { mappool_id: 103 } }],
        [],
      ],
    });
    expect(value).toBe(103);
  });

  it('falls back to lobby settings when no round has a mappool', async () => {
    const value = await resolvedMappool({
      results: [
        editionRow,
        tournamentRow,
        [{ id: 10, settings: {} }],
        [{ id: 99, round_id: 20 }],
        [{ id: 20, settings: {} }],
        [],
      ],
      bracketNodeId: 99,
      lobbyMappoolId: 104,
    });
    expect(value).toBe(104);
  });
});

describe('buildMatchRefereeOptions rules', () => {
  async function rulesFor(
    matchRules: Record<string, unknown>,
    roundSettings: Record<string, unknown> = {},
    editionSettings: Record<string, unknown> = {},
  ) {
    const { repo, lobby } = stubRepo();
    const { rules } = await buildMatchRefereeOptions({
      db: stubDb([
        [{ shortName: 'ED', settings: { ...editionSettings, match_rules: matchRules }, tournament_id: 1 }],
          tournamentRow,
        [{ id: 10, settings: roundSettings }],
      ]),
      repo,
      lobbyId: lobby.id,
    });
    return rules!;
  }
  const orderOf = (rules: Awaited<ReturnType<typeof rulesFor>>, id: string) => {
    const phase = rules.draftScript?.find((entry) => entry.id === id);
    return phase && 'order' in phase ? phase.order : undefined;
  };

  it('drafts with the configured ban and protect order', async () => {
    const edition = await rulesFor({ draft: { banOrder: 'abba', protectOrder: 'loser_first' } });
    expect([orderOf(edition, 'ban'), orderOf(edition, 'protect')]).toEqual(['abba', 'loser_first']);

    // A round that customizes the draft without an order keeps the edition one.
    const round = await rulesFor({ draft: { banOrder: 'abba' } }, { draft: { bansPerTeam: 1 } });
    expect([orderOf(round, 'ban'), orderOf(round, 'protect')]).toEqual(['abba', 'abab']);
  });

  it('keeps an explicit zero', async () => {
    const rules = await rulesFor({
      timeoutsPerTeam: 0,
      maxAbortsPerMap: 0,
      qualCloseSec: 0,
      timers: { abortGraceSec: 0, playerLagAbortSec: 0 },
      mp: { extraSlots: 0 },
    });
    expect(rules).toMatchObject({
      timeoutsPerTeam: 0,
      maxAbortsPerMap: 0,
      timers: { abortGraceSec: 0, playerLagAbortSec: 0, qualCloseSec: 0 },
      mp: { extraSlots: 0 },
    });
  });

  it('drafts tier bans and blind protects, and a round can turn them off', async () => {
    const special = { draft: { blindProtects: true, tierBan: { tier: 'T1', perTeam: 1 } } };
    const kinds = (rules: Awaited<ReturnType<typeof rulesFor>>) => rules.draftScript?.map((phase) => phase.type);
    const edition = await rulesFor(special);
    expect(edition.draftScript).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'protect', blind: true }),
      expect.objectContaining({ type: 'player_ban', tier: 'T1' }),
    ]));

    const round = await rulesFor(special, { draft: { blindProtects: false, tierBan: null } });
    expect(kinds(round)).not.toContain('player_ban');
    expect(round.draftScript).not.toEqual(expect.arrayContaining([expect.objectContaining({ blind: true })]));
  });

  it('checks on the field only the tiers with a limit per map', async () => {
    const rosterRules = {
      metric: 'rank',
      tiers: [{ name: 'T1', to: 9_999 }, { name: 'T3', from: 10_000, perMap: { min: 1 } }],
    };
    expect((await rulesFor({}, {}, { rosterRules })).lineupTiers).toEqual([{ name: 'T3', min: 1, max: null }]);
    expect((await rulesFor({})).lineupTiers).toEqual([]);
  });

  it('lets the higher seed choose', async () => {
    expect((await rulesFor({ rollOutcome: 'higher_seed_chooses' })).rollOutcome).toBe('higher_seed_chooses');
    expect((await rulesFor({ rollOutcome: 'nonsense' })).rollOutcome).toBe('winner_chooses');
  });

  it('uses the defaults when nothing is configured', async () => {
    expect(await rulesFor({})).toMatchObject({ timeoutsPerTeam: 1, maxAbortsPerMap: 2, mp: { extraSlots: 2 } });
  });
});
