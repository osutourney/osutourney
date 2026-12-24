import { sql } from 'drizzle-orm';
import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { divisions, editions } from './edition.js';
import { users } from './identity.js';

/** Columns shared by pool entries that receive a division after screening. */
const assignmentColumns = {
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  division_assigned_by: fkColumn('division_assigned_by'),
  division_assigned_at: timestamp('division_assigned_at', { withTimezone: true }),
  division_assignment_reason: text('division_assignment_reason'),
  division_assignment_source: varchar('division_assignment_source', { length: 24 }),
};

export const teams = pgTable('teams', {
  id: idColumn(),
  /**
   * Competition teams require an edition. Standalone practice sheets use
   * `source` workspace | legacy-workspace with `edition_id` NULL.
   */
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'cascade' }),
  /** Continuity key across editions; defaults from franchise_id_seq */
  franchise_id: fkColumn('franchise_id').notNull().default(sql`nextval('franchise_id_seq')`),
  captain_id: fkColumn('captain_id').references(() => users.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 96 }).notNull(),
  /** Legacy and unused: teams are identified by `name` only. Kept nullable so old rows survive. */
  shortName: varchar('short_name', { length: 16 }),
  logoUrl: text('logo_url'),
  status: varchar('status', { length: 32 }).notNull().default('forming'),
  /** manual | player | auto | draft | tryout | workspace | legacy-workspace */
  source: varchar('source', { length: 32 }).notNull().default('manual'),
  seed: integer('seed'),
  averageRank: integer('average_rank'),
  countries: jsonb('countries').notNull().default([]),
  /** Player ids (besides captain) allowed to edit lineup / schedule tools. */
  editorPlayerIds: jsonb('editor_player_ids').notNull().default([]),
  settings: jsonb('settings').notNull().default({}),
  ...assignmentColumns,
  ...timestamps(),
}, (table) => [
  index('teams_franchise_id_idx').on(table.franchise_id),
  index('teams_division_id_idx').on(table.division_id),
]);

export const players = pgTable('players', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  team_id: fkColumn('team_id').references(() => teams.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 32 }).notNull().default('registered'),
  rank: integer('rank'),
  /** Rank weighted by badges, when the edition uses BWS (`settings.rosterRules.bws`). */
  bws: integer('bws'),
  /** External skill rating, loaded by staff. */
  rating: doublePrecision('rating'),
  /** Tier of `settings.rosterRules.tiers` that the player falls in. */
  tier: varchar('tier', { length: 12 }),
  badge: varchar('badge', { length: 64 }),
  country: varchar('country', { length: 8 }),
  timezone: varchar('timezone', { length: 64 }),
  isReserve: boolean('is_reserve').notNull().default(false),
  profile: jsonb('profile').notNull().default({}),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow(),
  ...assignmentColumns,
  ...timestamps(),
}, (table) => [
  uniqueIndex('players_edition_user_idx').on(table.edition_id, table.user_id),
  index('players_team_id_idx').on(table.team_id),
  index('players_division_id_idx').on(table.division_id),
]);

export const staffMembers = pgTable('staff_members', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roles: jsonb('roles').notNull().default([]),
  permissions: jsonb('permissions').notNull().default([]),
  scopeType: varchar('scope_type', { length: 24 }),
  regionCodes: jsonb('region_codes').notNull().default([]),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  hostGuildId: varchar('host_guild_id', { length: 32 }),
  active: boolean('active').notNull().default(true),
  ...timestamps(),
}, (table) => [uniqueIndex('staff_members_edition_user_idx').on(table.edition_id, table.user_id)]);

export const teamInvites = pgTable('team_invites', {
  id: idColumn(),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  invited_by: fkColumn('invited_by').references(() => users.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  ...timestamps(),
}, (table) => [uniqueIndex('team_invites_team_user_idx').on(table.team_id, table.user_id)]);

export const screenings = pgTable('screenings', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  player_id: fkColumn('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  reviewer_id: fkColumn('reviewer_id').references(() => users.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  result: jsonb('result').notNull().default({}),
  notes: text('notes'),
  appealable: boolean('appealable').notNull().default(false),
  appealMessages: jsonb('appeal_messages').notNull().default([]),
  appealStatus: varchar('appeal_status', { length: 24 }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  ...timestamps(),
}, (table) => [uniqueIndex('screenings_edition_player_idx').on(table.edition_id, table.player_id)]);

/** Captain draft. The picks stay here until staff confirm it; only then are the teams created. */
export const teamDrafts = pgTable('team_drafts', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  /** Division the new teams go to. */
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 80 }).notNull(),
  /** setup | live | paused | review | completed */
  status: varchar('status', { length: 16 }).notNull().default('setup'),
  settings: jsonb('settings').notNull().default({}),
  /** Captains in picking order. */
  seats: jsonb('seats').notNull().default([]),
  turnEndsAt: timestamp('turn_ends_at', { withTimezone: true }),
  /** Time the turn had left when it was paused. */
  remainingMs: integer('remaining_ms'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  ...timestamps(),
}, (table) => [
  index('team_drafts_edition_idx').on(table.edition_id),
  // Two open drafts would offer the same players.
  uniqueIndex('team_drafts_open_idx').on(table.edition_id).where(sql`"status" in ('live', 'paused', 'review')`),
  index('team_drafts_turn_idx').on(table.turnEndsAt).where(sql`"status" = 'live'`),
]);

export const teamDraftPicks = pgTable('team_draft_picks', {
  id: idColumn(),
  draft_id: fkColumn('draft_id').notNull().references(() => teamDrafts.id, { onDelete: 'cascade' }),
  /** Position in the whole draft, from 0. */
  number: integer('number').notNull(),
  seat: integer('seat').notNull(),
  /** NULL: the turn was skipped. */
  player_id: fkColumn('player_id').references(() => players.id, { onDelete: 'set null' }),
  auto: boolean('auto').notNull().default(false),
  picked_by: fkColumn('picked_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps(),
}, (table) => [
  uniqueIndex('team_draft_picks_number_idx').on(table.draft_id, table.number),
  uniqueIndex('team_draft_picks_player_idx').on(table.draft_id, table.player_id),
]);

export const rosterSchema = { teams, players, staffMembers, teamInvites, screenings, teamDrafts, teamDraftPicks };
