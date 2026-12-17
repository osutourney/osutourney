import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { tournaments } from './tournament.js';

export const editions = pgTable('editions', {
  id: idColumn(),
  tournament_id: fkColumn('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  index: integer('index').notNull(),
  name: varchar('name', { length: 128 }).notNull(),
  /** Optional Bancho lobby prefix; falls back to tournaments.short_name */
  shortName: varchar('short_name', { length: 32 }),
  /** V1 lifecycle: draft → registration → screening → assignment → active → completed. */
  status: varchar('status', { length: 32 }).notNull().default('draft'),
  gamemode: varchar('gamemode', { length: 32 }).notNull().default('osu'),
  winCondition: varchar('win_condition', { length: 32 }).notNull().default('score'),
  teamSize: integer('team_size').notNull().default(4),
  teamRoster: integer('team_roster').notNull().default(8),
  teamFormationMode: varchar('team_formation_mode', { length: 32 }).notNull().default('players'),
  minRank: integer('min_rank'),
  maxRank: integer('max_rank'),
  countries: jsonb('countries').notNull().default([]),
  portal: jsonb('portal').notNull().default({}),
  registrationOpensAt: timestamp('registration_opens_at', { withTimezone: true }),
  registrationClosesAt: timestamp('registration_closes_at', { withTimezone: true }),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  /** Legacy ladder/feed columns are retained for old rows; V1 does not use them. */
  ladderEnabled: boolean('ladder_enabled').notNull().default(false),
  feedsIntoDivisionIds: jsonb('feeds_into_division_ids').notNull().default([]),
  guildOverrides: jsonb('guild_overrides').notNull().default({}),
  colors: jsonb('colors').notNull().default({}),
  settings: jsonb('settings').notNull().default({}),
  version: bigint('version', { mode: 'number' }).notNull().default(1),
  ...timestamps(),
}, (table) => [
  uniqueIndex('editions_tournament_index_idx').on(table.tournament_id, table.index),
  index('editions_tournament_id_idx').on(table.tournament_id),
]);

/**
 * Divisions belong to one edition in V1. Registrations start in the general
 * pool (division_id = NULL); assignment happens after screening.
 */
export const divisions = pgTable('divisions', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 96 }).notNull(),
  slug: varchar('slug', { length: 64 }).notNull(),
  description: text('description'),
  color: varchar('color', { length: 16 }),
  settings: jsonb('settings').notNull().default({}),
  /** Eligibility rules used to recommend this division during assignment. */
  eligibilityRules: jsonb('eligibility_rules').notNull().default({}),
  capacity: integer('capacity'),
  /** Manual division lifecycle: pending → running → completed. */
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  /** Prefilled from the final bracket node; host must explicitly confirm. */
  winnerTeamId: fkColumn('winner_team_id'),
  winnerSource: varchar('winner_source', { length: 24 }),
  winnerConfirmedAt: timestamp('winner_confirmed_at', { withTimezone: true }),
  winnerConfirmedBy: fkColumn('winner_confirmed_by'),
  active: boolean('active').notNull().default(true),
  ...timestamps(),
}, (table) => [
  uniqueIndex('divisions_edition_slug_idx').on(table.edition_id, table.slug),
  index('divisions_edition_id_idx').on(table.edition_id),
  index('divisions_edition_status_idx').on(table.edition_id, table.status),
]);

/** Kept for legacy structure data; V1 brackets are attached directly to divisions. */
export const phases = pgTable('phases', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  index: integer('index').notNull(),
  name: varchar('name', { length: 96 }).notNull(),
  type: varchar('type', { length: 16 }).notNull(),
  status: varchar('status', { length: 32 }).notNull().default('pending'),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  settings: jsonb('settings').notNull().default({}),
  ...timestamps(),
}, (table) => [
  uniqueIndex('phases_edition_index_idx').on(table.edition_id, table.index),
  index('phases_edition_id_idx').on(table.edition_id),
]);

export const eligibilityPolicies = pgTable('eligibility_policies', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 128 }).notNull(),
  rules: jsonb('rules').notNull().default({}),
  enabled: boolean('enabled').notNull().default(true),
  ...timestamps(),
}, (table) => [index('eligibility_policies_edition_id_idx').on(table.edition_id)]);

export const compositionTemplates = pgTable('composition_templates', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 128 }).notNull(),
  composition: jsonb('composition').notNull().default({}),
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps(),
}, (table) => [index('composition_templates_edition_id_idx').on(table.edition_id)]);

export const editionSchema = { editions, divisions, phases, eligibilityPolicies, compositionTemplates };
