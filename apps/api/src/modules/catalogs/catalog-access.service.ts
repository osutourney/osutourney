import { Injectable, UnauthorizedException } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts';
import { isPublicCatalogResource, type CatalogResource } from '@osutourney/catalogs';
import { OperationsService } from '@osutourney/operations';
import {
  EditionResolverService,
  StaffCapability,
  StaffPermissionService,
  StaffScopeError,
  type EditionResourceKind,
} from '@osutourney/roster';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';

const KIND_BY_RESOURCE: Partial<Record<CatalogResource, EditionResourceKind>> = {
  'staff-members': 'staffMember',
  rounds: 'round',
  mappools: 'mappool',
  beatmaps: 'beatmap',
  brackets: 'bracket',
  lobbies: 'lobby',
  matches: 'match',
  reveals: 'reveal',
  'schedule-requests': 'scheduleRequest',
};

/**
 * Public resources are open; the rest (lobbies, mappools, staff, ...) only show rows of
 * editions where the caller is staff (or platform operator / host guild admin).
 */
@Injectable()
export class CatalogAccessService {
  constructor(
    private readonly editions: EditionResolverService,
    private readonly permissions: StaffPermissionService,
    private readonly guildAdmin: GuildAdminAccessService,
    private readonly operations: OperationsService,
  ) {}

  async visibleRows<T extends { id?: unknown }>(
    resource: CatalogResource,
    rows: readonly T[],
    rawUserId: string | undefined,
  ): Promise<T[]> {
    if (isPublicCatalogResource(resource)) return [...rows];
    const userId = parseUserId(rawUserId);
    if (!userId) throw new UnauthorizedException('Authentication required');
    if (await this.operations.getMember(String(userId))) return [...rows];

    const kind = KIND_BY_RESOURCE[resource];
    if (!kind) return [];
    const verdictByEdition = new Map<number, boolean>();
    const visible: T[] = [];
    for (const row of rows) {
      const editionId = await this.editions.resolveResource(kind, row.id as number | string);
      if (!editionId) continue;
      if (!verdictByEdition.has(editionId)) {
        verdictByEdition.set(editionId, await this.canReadEdition(editionId, userId));
      }
      if (verdictByEdition.get(editionId)) visible.push(row);
    }
    return visible;
  }

  private async canReadEdition(editionId: number, userId: number): Promise<boolean> {
    const scope = await this.editions.resolveScopeTarget('edition', editionId);
    try {
      if (await this.permissions.hasCapability(editionId, userId, StaffCapability.ReadDashboard, scope)) return true;
    } catch (error) {
      if (!(error instanceof StaffScopeError)) throw error;
    }
    return Boolean(scope.hostGuildId) && this.guildAdmin.isGuildAdmin(String(userId), scope.hostGuildId!);
  }
}
