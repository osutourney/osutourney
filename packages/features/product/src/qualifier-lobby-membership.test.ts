import { describe, expect, it, vi } from 'vitest';
import {
  joinQualifierLobbyMembership,
  switchQualifierLobbyMembership,
} from './qualifier-lobby-membership.js';

function lobbyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    edition_id: 2,
    round_id: 4,
    status: 'scheduled',
    settings: { team_ids: [] },
    ...overrides,
  };
}

describe('qualifier lobby membership', () => {
  it('join adds team to an open qualifier lobby', async () => {
    const lobby = lobbyRow({ id: 20 });
    const round = { id: 4, name: 'Qualifiers', settings: { type: 'qualifiers' } };
    let selectCalls = 0;
    const tx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => {
              selectCalls += 1;
              if (selectCalls === 1 || selectCalls === 4) return [lobby];
              if (selectCalls === 2 || selectCalls === 3) return [round];
              return [{ ...lobby, settings: { team_ids: [3] } }];
            }),
          })),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(async () => []),
        })),
      })),
    };
    const db = {
      dbRead: {
        select: vi.fn(() => ({
          from: vi.fn(() => ({
            where: vi.fn(async () => []),
          })),
        })),
      },
      dbWrite: {
        transaction: vi.fn(async (run: (t: unknown) => Promise<unknown>) => run(tx)),
      },
    };
    const updated = await joinQualifierLobbyMembership(db as never, {
      edition_id: 2,
      lobby_id: 20,
      team_id: 3,
    });
    expect(updated.settings).toEqual({ team_ids: [3] });
  });

  it('switch moves team between lobbies', async () => {
    const from = lobbyRow({ id: 10, settings: { team_ids: [3, 4] } });
    const target = lobbyRow({ id: 20, settings: { team_ids: [] } });
    const round = { id: 4, settings: { type: 'qualifiers' } };
    const updates: unknown[] = [];
    const tx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => [target]),
          })),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn((values: unknown) => {
          updates.push(values);
          return { where: vi.fn(async () => []) };
        }),
      })),
    };
    let pass = 0;
    tx.select = vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            pass += 1;
            if (pass === 1) return [target];
            if (pass === 2) return [round];
            if (pass === 3) return [from];
            return [{ ...target, settings: { team_ids: [3] } }];
          }),
        })),
      })),
    }));
    const db = {
      dbRead: {
        select: vi.fn(() => ({
          from: vi.fn(() => ({
            where: vi.fn(async () => []),
          })),
        })),
      },
      dbWrite: {
        transaction: vi.fn(async (run: (t: unknown) => Promise<unknown>) => run(tx)),
      },
    };
    await switchQualifierLobbyMembership(db as never, {
      edition_id: 2,
      lobby_id: 20,
      team_id: 3,
      from_lobby_id: 10,
    });
    expect(updates.length).toBeGreaterThanOrEqual(2);
  });
});