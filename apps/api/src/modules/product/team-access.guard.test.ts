import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TeamAccessLevel, TeamAccessService } from '@osutourney/product';
import { StaffCapability, type EditionResolverService, type StaffPermissionService } from '@osutourney/roster';
import { describe, expect, it, vi } from 'vitest';
import type { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { TEAM_ACCESS_KEY, type TeamAccessOptions } from './team-access.constants.js';
import { TeamAccessGuard } from './team-access.guard.js';

function setup(level: TeamAccessLevel, opts: { staff?: boolean; guildAdmin?: boolean } = {}) {
  const access = {
    levelOf: vi.fn(async () => ({
      level,
      context: { teamId: 5, editionId: 9, captainId: null, actorIsPlayer: false, workspaceSettings: {} },
    })),
  } as unknown as TeamAccessService;
  const permissions = { hasCapability: vi.fn(async () => Boolean(opts.staff)) } as unknown as StaffPermissionService;
  const editions = { resolveScopeTarget: vi.fn(async () => ({ hostGuildId: 'g1' })) } as unknown as EditionResolverService;
  const guildAdmin = { runsTournament: vi.fn(async () => Boolean(opts.guildAdmin)) } as unknown as GuildAdminAccessService;
  const guard = new TeamAccessGuard(new Reflector(), access, permissions, editions, guildAdmin);
  return { guard, permissions };
}

function context(options: TeamAccessOptions, request: Record<string, unknown>): ExecutionContext {
  const handler = () => undefined;
  Reflect.defineMetadata(TEAM_ACCESS_KEY, options, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const sheetMember: TeamAccessOptions = {
  from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster,
};
const request = { userId: '7', params: { id: '3' }, body: {} };

describe('TeamAccessGuard', () => {
  it('lets a member through and never asks staff', async () => {
    const { guard, permissions } = setup('member');
    await expect(guard.canActivate(context(sheetMember, request))).resolves.toBe(true);
    expect(permissions.hasCapability).not.toHaveBeenCalled();
  });

  it('blocks a stranger', async () => {
    const { guard } = setup('none');
    await expect(guard.canActivate(context(sheetMember, request))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires captain level when asked, even for members', async () => {
    const { guard } = setup('member');
    const captainOnly = { ...sheetMember, level: 'captain' as const };
    await expect(guard.canActivate(context(captainOnly, request))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets staff with the capability, or the host guild admin, override', async () => {
    await expect(setup('none', { staff: true }).guard.canActivate(context(sheetMember, request))).resolves.toBe(true);
    await expect(setup('none', { guildAdmin: true }).guard.canActivate(context(sheetMember, request))).resolves.toBe(true);
  });

  it('allows a member to act on themself (leaving) but not on someone else', async () => {
    const leave: TeamAccessOptions = { ...sheetMember, level: 'captain', selfBodyField: 'user_id' };
    const { guard } = setup('member');
    await expect(guard.canActivate(context(leave, { ...request, body: { user_id: '7' } }))).resolves.toBe(true);
    await expect(guard.canActivate(context(leave, { ...request, body: { user_id: '8' } }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not let a stranger use the self-action escape', async () => {
    const leave: TeamAccessOptions = { ...sheetMember, level: 'captain', selfBodyField: 'user_id' };
    const { guard } = setup('none');
    await expect(guard.canActivate(context(leave, { ...request, body: { user_id: '7' } }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
