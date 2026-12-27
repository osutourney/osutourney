import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { users } from './identity.js';
import { tournaments } from './tournament.js';

export const entitlements = pgTable('entitlements', {
  id: idColumn(),
  guild_id: varchar('guild_id', { length: 32 }),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'cascade' }),
  tournament_id: fkColumn('tournament_id').references(() => tournaments.id, { onDelete: 'cascade' }),
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'cascade' }),
  key: varchar('key', { length: 64 }).notNull(),
  plan: varchar('plan', { length: 64 }).notNull().default('free'),
  status: varchar('status', { length: 24 }).notNull().default('active'),
  source: varchar('source', { length: 32 }).notNull(),
  paymentStatus: varchar('payment_status', { length: 32 }),
  billingInterval: varchar('billing_interval', { length: 16 }),
  limits: jsonb('limits').notNull().default({}),
  startsAt: timestamp('starts_at', { withTimezone: true }).defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  graceUntil: timestamp('grace_until', { withTimezone: true }),
  cancelsOn: timestamp('cancels_on', { withTimezone: true }),
  ...timestamps(),
}, (t) => [
  index('entitlements_user_id_idx').on(t.user_id),
  index('entitlements_tournament_id_idx').on(t.tournament_id),
  uniqueIndex('entitlements_guild_idx').on(t.guild_id),
]);

export const billingActions = pgTable('billing_actions', {
  id: idColumn(),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  entitlement_id: fkColumn('entitlement_id').references(() => entitlements.id, { onDelete: 'set null' }),
  provider: varchar('provider', { length: 32 }).notNull(),
  providerActionId: varchar('provider_action_id', { length: 128 }),
  type: varchar('type', { length: 32 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  amount: integer('amount'),
  currency: varchar('currency', { length: 3 }),
  payload: jsonb('payload').notNull().default({}),
  error: text('error'),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [uniqueIndex('billing_actions_provider_action_idx').on(t.provider, t.providerActionId)]);

export const billingSchema = { entitlements, billingActions };
