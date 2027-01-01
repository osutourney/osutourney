import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import {
  EditionResolverService,
  StaffCapability,
  StaffPermissionService,
  StaffScopeError,
} from '@osutourney/roster';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STAFF_CAPABILITY_KEY,
  STAFF_LOBBY_ROLE_KEY,
} from './staff-capability.constants.js';
import {
  StaffAuthorizationException,
  StaffCapabilityGuard,
} from './staff-capability.guard.js';

type Request = {
  userId?: string;
  method?: string;
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  route?: { path?: string };
};

function contextFor(request: Request, capability?: StaffCapability, lobbyRole = false): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('StaffCapabilityGuard', () => {
  const hasCapability = vi.fn(async () => true);
  const resolveResource = vi.fn(async () => 7);
  const resolveScopeTarget = vi.fn(async (..._args: unknown[]) => ({}));
  const resolveStaffEdition = vi.fn(async (): Promise<number | null> => null);
  const isGuildAdmin = vi.fn(async (..._args: unknown[]) => false);
  const resolveTournamentGuild = vi.fn(async () => ({ tournamentId: 3, guildId: 'mine' }));

  const permissions = { hasCapability } as unknown as StaffPermissionService;
  const editions = { resolveResource, resolveScopeTarget, resolveStaffEdition, resolveTournamentGuild } as unknown as EditionResolverService;
  const guildAdmin = {
    isGuildAdmin,
    runsTournament: async (userId: string, host: { hostOwnerId?: number | null; hostGuildId?: string | null }) =>
      host.hostOwnerId === Number(userId)
      || (Boolean(host.hostGuildId) && isGuildAdmin(userId, host.hostGuildId)),
  };

  const guardFor = (capability?: StaffCapability, lobbyRole = false) => {
    const reflector = {
      getAllAndOverride: (key: string) => {
        if (key === STAFF_CAPABILITY_KEY) return capability;
        if (key === STAFF_LOBBY_ROLE_KEY) return lobbyRole ? true : undefined;
        return undefined;
      },
    } as unknown as Reflector;
    return new StaffCapabilityGuard(
      reflector,
      permissions,
      editions,
      guildAdmin as never,
    );
  };

  beforeEach(() => {
    hasCapability.mockReset().mockResolvedValue(true);
    resolveResource.mockReset().mockResolvedValue(7);
    resolveScopeTarget.mockReset().mockResolvedValue({});
    resolveStaffEdition.mockReset().mockResolvedValue(null);
    isGuildAdmin.mockReset().mockResolvedValue(false);
  });

  it.each([
    ['a tournament', { tournament_id: 99 }],
    ['a server', { guild_id: 'victim' }],
  ])('does not let an own player vouch for %s of someone else', async (_name, target) => {
    const request: Request = {
      userId: '9', method: 'POST', body: { playerId: 1, ...target }, route: { path: '/dashboard/editions' },
    };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request))).rejects.toThrow('different edition');
  });

  it('checks the ids of a read too', async () => {
    const request: Request = {
      userId: '9', method: 'GET', query: { playerId: 1, tournamentId: 99 }, route: { path: '/dashboard/editions' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request))).rejects.toThrow('different edition');
  });

  it.each([
    ['a bracket node in lobby settings', { settings: { bracket_node_id: 500 } }],
    ['a team in lobby settings', { settings: { team_ids: [500] } }],
    ['a team in node state', { state: { home_team_id: 500 } }],
    ['a following node', { next_node_id: 500 }],
    ['a following node for the loser', { loser_next_node_id: 500 }],
    ['a winner', { winner_team_id: 500 }],
  ])('does not let an own edition write %s of another one', async (_name, extra) => {
    resolveResource.mockImplementation((async (_kind: string, id: number) => (id === 500 ? 8 : 7)) as never);
    const request: Request = {
      userId: '9', method: 'POST', body: { edition_id: 7, ...extra }, route: { path: '/dashboard/competition/lobbies' },
    };
    await expect(guardFor(StaffCapability.ModifyLobbies).canActivate(contextFor(request))).rejects.toThrow('different edition');
  });

  it('lets a tournament be moved, leaving the new server to its handler', async () => {
    const request: Request = {
      userId: '9', method: 'PATCH', params: { id: '3' }, body: { guild_id: 'other' },
      route: { path: '/dashboard/tournaments/:id' },
    };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request))).resolves.toBe(true);
  });

  it('rejects a write that names a match of another edition next to an own team', async () => {
    resolveResource.mockImplementation((async (kind: string) => (kind === 'match' ? 8 : 7)) as never);
    const request: Request = {
      userId: '9',
      method: 'POST',
      body: { team_id: 1, match_id: 2 },
      route: { path: '/dashboard/competition/team-scores' },
    };
    const guard = guardFor(StaffCapability.ModifyScores);
    await expect(guard.canActivate(contextFor(request))).rejects.toThrow('different edition');
    resolveResource.mockResolvedValue(7);
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
  });

  it('resolves the edition from the owned resource and passes with the right capability', async () => {
    const request: Request = {
      userId: '9',
      params: { id: '42' },
      route: { path: '/dashboard/players/:id' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .resolves.toBe(true);
    expect(resolveResource).toHaveBeenCalledWith('player', 42);
    expect(hasCapability).toHaveBeenCalledWith(7, 9, StaffCapability.ReadDashboard, {});
  });

  it('rejects an explicit edition_id that does not own the resource', async () => {
    resolveResource.mockResolvedValueOnce(8);
    const request: Request = {
      userId: '9',
      params: { id: '42' },
      body: { edition_id: '7' },
      route: { path: '/dashboard/players/:id' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CAPABILITY' });
  });

  it('rejects when no edition reference can be resolved', async () => {
    const request: Request = { userId: '9', params: {}, route: { path: '/dashboard/players' } };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .rejects.toMatchObject({ code: 'EDITION_NOT_RESOLVED' });
  });

  it('allows Discord guild admins to create a tournament before any edition exists', async () => {
    resolveResource.mockResolvedValueOnce(null);
    resolveScopeTarget.mockResolvedValueOnce({ hostGuildId: 'guild-1' });
    isGuildAdmin.mockResolvedValueOnce(true);
    const request: Request = {
      userId: '9',
      body: { guild_id: 'guild-1', name: 'Cup', shortName: 'cup' },
      route: { path: '/dashboard/tournaments' },
    };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request, StaffCapability.ManageAll)))
      .resolves.toBe(true);
    expect(isGuildAdmin).toHaveBeenCalledWith('9', 'guild-1');
    expect(hasCapability).not.toHaveBeenCalled();
  });

  it('allows Discord guild admins when staff capability is missing on an existing edition', async () => {
    hasCapability.mockResolvedValueOnce(false);
    resolveScopeTarget.mockResolvedValue({ hostGuildId: 'guild-1' });
    isGuildAdmin.mockResolvedValueOnce(true);
    const request: Request = {
      userId: '9',
      query: { edition_id: 7 },
      route: { path: '/dashboard/screenings' },
    };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request, StaffCapability.ManageAll)))
      .resolves.toBe(true);
    expect(isGuildAdmin).toHaveBeenCalledWith('9', 'guild-1');
  });

  it('lets the owner of the tournament manage it without a server', async () => {
    hasCapability.mockResolvedValueOnce(false);
    resolveScopeTarget.mockResolvedValue({ hostGuildId: null, hostOwnerId: 9 });
    const request: Request = { userId: '9', query: { edition_id: 7 }, route: { path: '/dashboard/screenings' } };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request, StaffCapability.ManageAll)))
      .resolves.toBe(true);
    expect(isGuildAdmin).not.toHaveBeenCalled();
  });

  it('never lets the client choose the guild that owns an edition', async () => {
    hasCapability.mockResolvedValue(false);
    isGuildAdmin.mockImplementation(async (...args: unknown[]) => args[1] === 'mine');
    resolveScopeTarget.mockImplementation(async (...args: unknown[]) =>
      ({ hostGuildId: args[0] === 'edition' ? 'theirs' : 'mine' }));
    const attempt = (body: Record<string, unknown>) =>
      guardFor(StaffCapability.ManageAll).canActivate(contextFor({
        userId: '9', body: { edition_id: 7, ...body }, route: { path: '/dashboard/players' },
      }));

    await expect(attempt({ host_guild_id: 'mine' })).rejects.toMatchObject({ code: 'INSUFFICIENT_CAPABILITY' });
    // The attacker's guild has no editions of its own.
    resolveResource.mockResolvedValue(null as never);
    await expect(attempt({ guild_id: 'mine' })).rejects.toMatchObject({ code: 'INSUFFICIENT_CAPABILITY' });
  });

  it('lets staff of any edition read its tournament, but not manage it', async () => {
    resolveStaffEdition.mockResolvedValue(3);
    const request = (): Request => ({ userId: '9', params: { id: '1' }, route: { path: '/dashboard/tournaments/:id' } });
    await guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request()));
    expect(hasCapability).toHaveBeenLastCalledWith(3, 9, StaffCapability.ReadDashboard, {});
    await guardFor(StaffCapability.ManageAll).canActivate(contextFor(request()));
    expect(hasCapability).toHaveBeenLastCalledWith(7, 9, StaffCapability.ManageAll, {});
  });

  it('accepts a numeric edition id in the request body', async () => {
    const request: Request = { userId: '9', body: { edition_id: 12 }, route: { path: '/dashboard/players' } };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request, StaffCapability.ManageAll)))
      .resolves.toBe(true);
    expect(resolveResource).not.toHaveBeenCalled();
    expect(hasCapability).toHaveBeenCalledWith(12, 9, StaffCapability.ManageAll, {});
  });

  it('rejects conflicting edition ids from body and query', async () => {
    const request: Request = {
      userId: '9',
      body: { edition_id: 7 },
      query: { edition_id: '8' },
      route: { path: '/dashboard/players' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .rejects.toMatchObject({ code: 'INVALID_ID' });
  });

  it('never treats a generic query id as an edition id', async () => {
    const request: Request = {
      userId: '9',
      params: { id: '42' },
      query: { id: '7' },
      route: { path: '/dashboard/players/:id' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .resolves.toBe(true);
    expect(resolveResource).toHaveBeenCalledWith('player', 42);
    expect(hasCapability).toHaveBeenCalledWith(7, 9, StaffCapability.ReadDashboard, {});
  });

  it('rejects unauthenticated requests', async () => {
    const request: Request = { body: { edition_id: 7 }, route: { path: '/dashboard/players' } };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });

  it('rejects invalid resource ids', async () => {
    const request: Request = {
      userId: '9',
      params: { id: 'not-a-number' },
      route: { path: '/dashboard/players/:id' },
    };
    await expect(guardFor(StaffCapability.ReadDashboard).canActivate(contextFor(request, StaffCapability.ReadDashboard)))
      .rejects.toMatchObject({ code: 'INVALID_ID' });
  });

  it('rejects insufficient capability', async () => {
    hasCapability.mockResolvedValueOnce(false);
    const request: Request = { userId: '9', body: { edition_id: 7 }, route: { path: '/dashboard/players' } };
    await expect(guardFor(StaffCapability.ManageAll).canActivate(contextFor(request, StaffCapability.ManageAll)))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CAPABILITY' });
  });

  it('translates a scoped denial into insufficient capability', async () => {
    hasCapability.mockRejectedValueOnce(new StaffScopeError());
    const request: Request = {
      userId: '9',
      params: { id: '42' },
      route: { path: '/dashboard/players/:id' },
    };
    await expect(guardFor(StaffCapability.ManageScopedRoster).canActivate(contextFor(request, StaffCapability.ManageScopedRoster)))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CAPABILITY' });
  });

  it.each([
    ['an edition route', { params: { editionId: '7' }, body: { country_code: 'PE', division_id: 4 }, route: { path: '/dashboard/editions/:editionId/drafts' } }, undefined],
    ['a write with a query', { body: { edition_id: 7 }, query: { country_code: 'PE' }, route: { path: '/dashboard/teams' } }, undefined],
  ])('does not take the staff scope from the client on %s', async (_name, request) => {
    await guardFor(StaffCapability.ManageScopedRoster)
      .canActivate(contextFor({ userId: '9', method: 'POST', ...request }));
    expect(hasCapability).toHaveBeenCalledWith(7, 9, StaffCapability.ManageScopedRoster,
      expect.objectContaining({ countryCode: undefined }));
  });

  it('derives the lobby-role capability from :role', async () => {
    const request: Request = {
      userId: '9',
      params: { id: '42', role: 'streamer' },
      route: { path: '/dashboard/competition/lobbies/:id/roles/:role/join' },
    };
    await expect(guardFor(undefined, true).canActivate(contextFor(request, undefined, true)))
      .resolves.toBe(true);
    expect(hasCapability).toHaveBeenCalledWith(7, 9, StaffCapability.JoinLobbyAsStreamer, {});
  });

  it('rejects unsupported lobby roles', async () => {
    const request: Request = {
      userId: '9',
      params: { id: '42', role: 'admin' },
      route: { path: '/dashboard/competition/lobbies/:id/roles/:role/join' },
    };
    await expect(guardFor(undefined, true).canActivate(contextFor(request, undefined, true)))
      .rejects.toBeInstanceOf(StaffAuthorizationException);
    expect(hasCapability).not.toHaveBeenCalled();
  });
});
