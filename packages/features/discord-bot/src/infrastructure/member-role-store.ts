import type { Database } from '@osutourney/database';
import { discordMemberRoles } from '@osutourney/database/discord-bot';
import { and, eq } from 'drizzle-orm';
import type { MemberRoleStore } from '../application/member-role-sync.js';

export function createMemberRoleStore(db: Database): MemberRoleStore {
  return {
    ofGuild: (guildId) => db.select().from(discordMemberRoles).where(eq(discordMemberRoles.guild_id, guildId)),
    async save(guildId, userId, values) {
      const row = { ...values, updatedAt: new Date() };
      await db.insert(discordMemberRoles).values({ guild_id: guildId, user_id: userId, ...row })
        .onConflictDoUpdate({ target: [discordMemberRoles.guild_id, discordMemberRoles.user_id], set: row });
    },
    async remove(guildId, userId) {
      await db.delete(discordMemberRoles)
        .where(and(eq(discordMemberRoles.guild_id, guildId), eq(discordMemberRoles.user_id, userId)));
    },
  };
}
