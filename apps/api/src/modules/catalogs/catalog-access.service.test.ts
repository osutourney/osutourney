import { UnauthorizedException } from '@nestjs/common';
import type { OperationsService } from '@osutourney/operations';
import type { EditionResolverService, StaffPermissionService } from '@osutourney/roster';
import { describe, expect, it, vi } from 'vitest';
import type { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { CatalogAccessService } from './catalog-access.service.js';

function service(opts: { editionOf?: Record<number, number>; staffOf?: number[]; platform?: boolean }) {
  const editions = {
    resolveResource: vi.fn(async (_kind: string, id: number) => opts.editionOf?.[id] ?? null),
    resolveScopeTarget: vi.fn(async () => ({ hostGuildId: null })),
  } as unknown as EditionResolverService;
  const permissions = {
    hasCapability: vi.fn(async (edition: number) => (opts.staffOf ?? []).includes(edition)),
  } as unknown as StaffPermissionService;
  const guildAdmin = { runsTournament: vi.fn(async () => false) } as unknown as GuildAdminAccessService;
  const operations = { getMember: vi.fn(async () => (opts.platform ? { id: 1 } : null)) } as unknown as OperationsService;
  return new CatalogAccessService(editions, permissions, guildAdmin, operations);
}

const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];

describe('CatalogAccessService', () => {
  it('leaves public resources open, even anonymously', async () => {
    await expect(service({}).visibleRows('teams', rows, undefined)).resolves.toEqual(rows);
  });

  it('requires authentication for staff-only resources', async () => {
    await expect(service({}).visibleRows('lobbies', rows, undefined)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('keeps only rows of editions where the caller is staff', async () => {
    const svc = service({ editionOf: { 1: 10, 2: 20, 3: 10 }, staffOf: [10] });
    await expect(svc.visibleRows('lobbies', rows, '7')).resolves.toEqual([{ id: 1 }, { id: 3 }]);
  });

  it('drops rows whose edition cannot be resolved', async () => {
    const svc = service({ editionOf: { 1: 10 }, staffOf: [10] });
    await expect(svc.visibleRows('mappools', rows, '7')).resolves.toEqual([{ id: 1 }]);
  });

  it('shows everything to platform operators', async () => {
    await expect(service({ platform: true }).visibleRows('lobbies', rows, '7')).resolves.toEqual(rows);
  });
});
