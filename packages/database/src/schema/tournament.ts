import { timestamp, boolean, index, jsonb, pgTable, text, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { idColumn, timestamps } from './common.js';

export const tournaments = pgTable('tournaments', {
  id: idColumn(),
  guild_id: varchar('guild_id', { length: 32 }).notNull(),
  name: varchar('name', { length: 128 }).notNull(),
  shortName: varchar('short_name', { length: 32 }).notNull(),
  description: text('description'),
  logoUrl: text('logo_url'),
  rules: jsonb('rules').notNull().default({}),
  settings: jsonb('settings').notNull().default({}),
  active: boolean('active').notNull().default(true),
  /** Set by platform staff only: a verified tournament weighs more in ratings. */
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  ...timestamps(),
}, (table) => [
  uniqueIndex('tournaments_guild_short_name_idx').on(table.guild_id, table.shortName),
]);

export const tournamentSchema = { tournaments };
