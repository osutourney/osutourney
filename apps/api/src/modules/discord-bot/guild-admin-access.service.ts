import { Inject, Injectable } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts/ids';
import type { Database } from '@osutourney/database';
import { DiscordGuildService } from '@osutourney/discord-bot';
import { isHostGuildAdmin } from '@osutourney/wiring';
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

  /** The owner of a tournament, or an admin of the server it works in. */
  async runsTournament(
    userId: string | number | undefined,
    host: { hostOwnerId?: number | null; hostGuildId?: string | null },
  ): Promise<boolean> {
    const uid = parseUserId(userId);
    if (uid == null) return false;
    if (host.hostOwnerId === uid) return true;
    return Boolean(host.hostGuildId) && this.isGuildAdmin(uid, host.hostGuildId!);
  }

  async isGuildAdmin(userId: string | number | undefined, guildId: string): Promise<boolean> {
    const uid = parseUserId(userId);
    const gid = guildId.trim();
    if (uid == null || !gid) return false;

    return isHostGuildAdmin({ dbRead: this.dbRead, dbWrite: this.dbWrite }, this.guilds, uid, gid);
  }
}
