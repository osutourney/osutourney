import { Inject, Injectable } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts';
import { platformMembers, type Database } from '@osutourney/database';
import {
  DiscordGuildService,
  isDiscordAdminPermissions,
} from '@osutourney/discord-bot';
import { DrizzleUserRepository, getDiscordAccessToken } from '@osutourney/identity';
import { and, eq } from 'drizzle-orm';
import { DB_READ, DB_WRITE } from '../data.module.js';

/**
 * Host-guild bootstrap auth: Discord server owners/admins (and platform ops)
 * may manage a guild before any edition staff row exists.
 */
@Injectable()
export class GuildAdminAccessService {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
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

    try {
      const accessToken = await getDiscordAccessToken(new DrizzleUserRepository(this.dbWrite, this.dbRead), uid);
      if (!accessToken) return false;
      const oauthGuilds = await this.guilds.userGuilds(accessToken);
      const match = oauthGuilds.find((guild) => guild.id === gid);
      if (!match) return false;
      return match.owner || isDiscordAdminPermissions(match.permissions);
    } catch {
      return false;
    }
  }
}
