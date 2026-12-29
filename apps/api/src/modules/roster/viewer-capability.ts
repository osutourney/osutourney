import { parseUserId } from '@osutourney/contracts/ids';
import {
  EditionResolverService,
  StaffCapability,
  StaffPermissionService,
  guildAdminAccess,
} from '@osutourney/roster';
import type { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';

export type ViewerCapabilityDeps = {
  permissions: StaffPermissionService;
  editions: EditionResolverService;
  guildAdmin: GuildAdminAccessService;
};

/**
 * Whether an optional viewer holds `capability` on the edition: as staff, or as an admin of
 * the host Discord guild. For public endpoints that show more to staff (private stats,
 * draft previews); guarded endpoints use `RequireStaffCapability` instead.
 */
export async function viewerHasCapability(
  deps: ViewerCapabilityDeps,
  editionId: number,
  userId: string | undefined,
  capability: StaffCapability,
): Promise<boolean> {
  if (!userId) return false;
  const parsed = parseUserId(userId);
  if (!parsed) return false;
  const access = await deps.permissions.getAccess(editionId, parsed);
  if (access?.capabilities.includes(capability)) return true;
  const { hostGuildId } = await deps.editions.resolveScopeTarget('edition', editionId);
  if (hostGuildId && await deps.guildAdmin.isGuildAdmin(userId, hostGuildId)) {
    return guildAdminAccess(access).capabilities.includes(capability);
  }
  return false;
}
