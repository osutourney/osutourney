import { jsonb, pgTable, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { users } from './identity.js';

/** The roles the bot gave each member of a server, so it only ever takes back its own. */
export const discordMemberRoles = pgTable('discord_member_roles', {
  id: idColumn(),
  guild_id: varchar('guild_id', { length: 32 }).notNull(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** Given and not taken back yet. */
  roleIds: jsonb('role_ids').$type<string[]>().notNull().default([]),
  /** What the member should have had then: it differs when Discord refused something. */
  wantedIds: jsonb('wanted_ids').$type<string[]>().notNull().default([]),
  ...timestamps(),
}, (t) => [uniqueIndex('discord_member_roles_guild_user_idx').on(t.guild_id, t.user_id)]);

export const discordSchema = { discordMemberRoles };
