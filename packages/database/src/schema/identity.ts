import { boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';

export const users = pgTable('users', {
  id: idColumn(),
  discordId: varchar('discord_id', { length: 32 }),
  osuId: varchar('osu_id', { length: 32 }),
  username: varchar('username', { length: 64 }).notNull(),
  avatarUrl: text('avatar_url'),
  countryCode: varchar('country_code', { length: 2 }),
  timezone: varchar('timezone', { length: 64 }),
  profile: jsonb('profile').notNull().default({}),
  disabled: boolean('disabled').notNull().default(false),
  ...timestamps(),
}, (table) => [
  uniqueIndex('users_discord_id_idx').on(table.discordId),
  uniqueIndex('users_osu_id_idx').on(table.osuId),
]);

export const apiKeys = pgTable('api_keys', {
  id: idColumn(),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 128 }).notNull(),
  keyHash: text('key_hash').notNull(),
  /** Discord guild this integration key is bound to. */
  guild_id: varchar('guild_id', { length: 32 }),
  /** `read` = site/content GET + WS; `write` = also edition content mutations. */
  accessMode: varchar('access_mode', { length: 16 }).notNull().default('read'),
  /**
   * Tournament ids this key may access within `guild_id`.
   * `null` means every tournament hosted by that guild.
   */
  tournamentIds: jsonb('tournament_ids'),
  /** @deprecated Prefer guild_id + accessMode + tournamentIds. Kept for row shape. */
  scopes: jsonb('scopes').notNull().default([]),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revoked: boolean('revoked').notNull().default(false),
  ...timestamps(),
}, (table) => [
  uniqueIndex('api_keys_key_hash_idx').on(table.keyHash),
  index('api_keys_user_id_idx').on(table.user_id),
  index('api_keys_guild_id_idx').on(table.guild_id),
]);

export const identitySchema = { users, apiKeys };
