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

const editionRow = [{
  edition: { shortName: 'ED', settings: { match_rules: {} } },
  tournamentShort: 'OT',
}];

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
