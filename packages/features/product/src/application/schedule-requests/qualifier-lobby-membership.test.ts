import { describe, expect, it } from 'vitest';
import {
  joinQualifierLobbyMembership,
  switchQualifierLobbyMembership,
} from './qualifier-lobby-membership.js';
import { createProductStore } from '../../infrastructure/store.js';
import { stubSources } from '../../domain/sources.fixture.js';
import { selectQueue } from '../select-queue.fixture.js';

const round = { id: 4, name: 'Qualifiers', settings: { type: 'qualifiers' } };
const lobbyRow = (overrides: Record<string, unknown> = {}) => ({
  id: 10, edition_id: 2, round_id: 4, status: 'scheduled', settings: { team_ids: [] as number[] }, ...overrides,
});

function dbWith(answers: unknown[][]) {
  const updates: unknown[] = [];
  const tx = {
    execute: async () => [],
    select: selectQueue(answers).select,
    update: () => ({ set: (values: { settings: unknown }) => {
      updates.push(values.settings);
      return { where: async () => [] };
    } }),
  };
  const db = {
    dbRead: { select: selectQueue([]).select },
    dbWrite: { transaction: async (run: (value: unknown) => Promise<unknown>) => run(tx) },
  };
  return { db: createProductStore(db as never), updates };
}

describe('qualifier lobby membership', () => {
  it('join adds team to an open qualifier lobby', async () => {
    const lobby = lobbyRow({ id: 20 });
    const { db, updates } = dbWith([[lobby], [round], [], [lobby], [lobby], [lobby]]);
    await joinQualifierLobbyMembership(db, stubSources(), { edition_id: 2, lobby_id: 20, team_id: 3 });
    expect(updates).toEqual([{ team_ids: [3] }]);
  });

  it('does not seat a team in a full lobby', async () => {
    const lobby = lobbyRow({ id: 20, settings: { team_ids: [4], max_teams: 1 } });
    const { db, updates } = dbWith([[lobby], [round], [], [lobby], [lobby]]);
    await expect(joinQualifierLobbyMembership(db, stubSources(), { edition_id: 2, lobby_id: 20, team_id: 3 }))
      .rejects.toMatchObject({ domainKind: 'conflict' });
    expect(updates).toEqual([]);
  });

  it('switch moves team between lobbies', async () => {
    const from = lobbyRow({ settings: { team_ids: [3, 4] } });
    const target = lobbyRow({ id: 20 });
    const { db, updates } = dbWith([[target], [round], [from], [round], [from], [round], [from], [target], [target]]);
    await switchQualifierLobbyMembership(db, stubSources(), { edition_id: 2, lobby_id: 20, team_id: 3, from_lobby_id: 10 });
    expect(updates).toEqual([{ team_ids: [4] }, { team_ids: [3] }]);
  });

  it('does not let a team leave a lobby already played, whatever the client says', async () => {
    const played = lobbyRow({ status: 'closed', settings: { team_ids: [3] } });
    const { db, updates } = dbWith([[lobbyRow({ id: 20 })], [round], [played], [round], [played], [round]]);
    await expect(switchQualifierLobbyMembership(db, stubSources(), { edition_id: 2, lobby_id: 20, team_id: 3, from_lobby_id: 99 }))
      .rejects.toMatchObject({ domainKind: 'invalid' });
    expect(updates).toEqual([]);
  });
});
