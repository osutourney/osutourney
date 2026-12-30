import { timestamp, boolean, index, jsonb, pgTable, text, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { users } from './identity.js';

export const tournaments = pgTable('tournaments', {
  id: idColumn(),
  /** Discord server the tournament works in; chosen by its staff, not its owner. */
  main_guild_id: varchar('main_guild_id', { length: 32 }),
  ownerUserId: fkColumn('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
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
  uniqueIndex('tournaments_main_guild_short_name_idx').on(table.main_guild_id, table.shortName),
]);

export const tournamentSchema = { tournaments };
