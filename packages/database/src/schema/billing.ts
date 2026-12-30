import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { users } from './identity.js';
import { tournaments } from './tournament.js';

/** Guild donations from before licenses. Nothing writes it; kept until a later migration drops it. */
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
  tournament_id: fkColumn('tournament_id').references(() => tournaments.id, { onDelete: 'set null' }),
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
}, (t) => [
  uniqueIndex('billing_actions_provider_action_idx').on(t.provider, t.providerActionId),
  index('billing_actions_tournament_id_idx').on(t.tournament_id),
]);

/** Ledger of paid edition credits of a tournament; its balance is the sum of `delta`. */
export const licenseCredits = pgTable('license_credits', {
  id: idColumn(),
  tournament_id: fkColumn('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  delta: integer('delta').notNull(),
  reason: varchar('reason', { length: 24 }).notNull(),
  billing_action_id: fkColumn('billing_action_id').references(() => billingActions.id, { onDelete: 'set null' }),
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'set null' }),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('license_credits_tournament_id_idx').on(t.tournament_id),
  // A payment grants its credits once.
  uniqueIndex('license_credits_billing_action_idx').on(t.billing_action_id),
]);

/** One row per opened edition. It outlives the edition, so deleting one does not free its slot. */
export const editionLicenses = pgTable('edition_licenses', {
  id: idColumn(),
  tournament_id: fkColumn('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'set null' }),
  tier: varchar('tier', { length: 8 }).notNull(),
  year: integer('year').notNull(),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  activatedAt: timestamp('activated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('edition_licenses_edition_id_idx').on(t.edition_id),
  index('edition_licenses_tournament_year_idx').on(t.tournament_id, t.year),
]);

/** A perk funded by platform donations; operators switch it on and off. */
export const licensePerks = pgTable('license_perks', {
  id: idColumn(),
  kind: varchar('kind', { length: 32 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  description: varchar('description', { length: 400 }).notNull().default(''),
  amount: integer('amount').notNull().default(0),
  reference: varchar('reference', { length: 128 }).notNull().default(''),
  audience: varchar('audience', { length: 16 }).notNull().default('supporters'),
  active: boolean('active').notNull().default(false),
  ...timestamps(),
});

/** Tournaments that get the supporter-only perks. */
export const licenseSupporters = pgTable('license_supporters', {
  id: idColumn(),
  tournament_id: fkColumn('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  note: varchar('note', { length: 200 }).notNull().default(''),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('license_supporters_tournament_idx').on(t.tournament_id)]);

export const billingSchema = {
  entitlements, billingActions, licenseCredits, editionLicenses, licensePerks, licenseSupporters,
};
