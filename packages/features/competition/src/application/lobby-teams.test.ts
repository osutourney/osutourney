import { describe, expect, it, vi } from 'vitest';
import { addLobbyTeam, removeLobbyTeam } from './lobbies.js';

function lobby(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    edition_id: 2,
    settings: { team_ids: [] as number[] },
    ...overrides,
  };
}

describe('lobby team membership (staff)', () => {
  it('adds a team and patches settings.team_ids', async () => {
    const row = lobby();
    const repo = {
      getLobby: vi.fn(async () => row),
      listLobbies: vi.fn(async () => [row]),
      patchLobbySettings: vi.fn(async (_id: number, values: Record<string, unknown>) => ({
        ...row,
        settings: { ...row.settings, ...values },
      })),
    };
    const audit = vi.fn(async () => undefined);

    const updated = await addLobbyTeam(repo as never, audit, 10, 3);

    expect(repo.patchLobbySettings).toHaveBeenCalledWith(10, { team_ids: [3] });
    expect(updated).toMatchObject({ settings: { team_ids: [3] } });
    expect(audit).toHaveBeenCalled();
  });

  it('moves a team off sibling lobbies when adding', async () => {
    const target = lobby({ id: 10, settings: { team_ids: [] } });
    const sibling = lobby({ id: 11, settings: { team_ids: [3, 4] } });
    const repo = {
      getLobby: vi.fn(async () => target),
      listLobbies: vi.fn(async () => [target, sibling]),
      patchLobbySettings: vi.fn(async (id: number, values: Record<string, unknown>) => ({
        id,
        settings: values,
      })),
    };

    await addLobbyTeam(repo as never, vi.fn(async () => undefined), 10, 3);

    expect(repo.patchLobbySettings).toHaveBeenCalledWith(11, { team_ids: [4] });
    expect(repo.patchLobbySettings).toHaveBeenCalledWith(10, { team_ids: [3] });
  });

  it('removes a team from settings.team_ids', async () => {
    const row = lobby({ settings: { team_ids: [3, 4] } });
    const repo = {
      getLobby: vi.fn(async () => row),
      patchLobbySettings: vi.fn(async (_id: number, values: Record<string, unknown>) => ({
        ...row,
        settings: { ...row.settings, ...values },
      })),
    };

    await removeLobbyTeam(repo as never, vi.fn(async () => undefined), 10, 3);

    expect(repo.patchLobbySettings).toHaveBeenCalledWith(10, { team_ids: [4] });
  });
});
