import { Inject, Injectable } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts';
import { platformMembers, users, type Database } from '@osutourney/database';
import {
  DiscordGuildService,
  isDiscordAdminPermissions,
} from '@osutourney/discord-bot';
import { decryptSecret } from '@osutourney/identity';
import { and, eq } from 'drizzle-orm';
import { DB_READ } from '../data.module.js';

/**
 * Host-guild bootstrap auth: Discord server owners/admins (and platform ops)
 * may manage a guild before any edition staff row exists.
 */
@Injectable()
export class GuildAdminAccessService {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    private readonly guilds: DiscordGuildService,
  ) {}

  async isGuildAdmin(userId: string | number | undefined, guildId: string): Promise<boolean> {
    const uid = parseUserId(userId);
    const gid = guildId.trim();
    if (uid == null || !gid) return false;

    const [platform] = await this.dbRead
      .select({ id: platformMembers.id })
      .from(platformMembers)
      .where(and(eq(platformMembers.user_id, uid), eq(platformMembers.active, true)))
      .limit(1);
    if (platform) return true;

    const [user] = await this.dbRead.select().from(users).where(eq(users.id, uid)).limit(1);
    if (!user) return false;
    const profile = (user.profile ?? {}) as Record<string, unknown>;
    const discordTokens = (profile.discordTokens ?? {}) as Record<string, unknown>;
    const encryptedAccess = typeof discordTokens.accessToken === 'string'
      ? discordTokens.accessToken
      : (typeof discordTokens.access_token === 'string' ? discordTokens.access_token : '');
    const accessToken = encryptedAccess ? decryptSecret(encryptedAccess) : '';
    if (!accessToken) return false;

    try {
      const oauthGuilds = await this.guilds.userGuilds(accessToken);
      const match = oauthGuilds.find((guild) => guild.id === gid);
      if (!match) return false;
      return match.owner || isDiscordAdminPermissions(match.permissions);
    } catch {
      return false;
    }
  }
}
