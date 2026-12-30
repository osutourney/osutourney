import type { DbPair } from '@osutourney/database';
import { isDiscordAdminPermissions, type DiscordGuildService } from '@osutourney/discord-bot';
import { createUserRepository, getDiscordAccessToken } from '@osutourney/identity';
import { isActivePlatformMember } from '@osutourney/operations';

/**
 * Host-guild bootstrap auth: Discord server owners/admins (and platform ops)
 * may manage a guild before any edition staff row exists.
 */
export async function isHostGuildAdmin(db: DbPair, guilds: DiscordGuildService, userId: number, guildId: string): Promise<boolean> {
  if (await isActivePlatformMember(db.dbRead, userId)) return true;
  try {
    const accessToken = await getDiscordAccessToken(createUserRepository(db.dbWrite, db.dbRead), userId);
    if (!accessToken) return false;
    const match = (await guilds.userGuilds(accessToken)).find((guild) => guild.id === guildId);
    return Boolean(match && (match.owner || isDiscordAdminPermissions(match.permissions)));
  } catch {
    return false;
  }
}
