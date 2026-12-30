import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { divisions, editions, phases } from './edition.js';
import { users } from './identity.js';
import { players, teams } from './roster.js';

export const rounds = pgTable('rounds', {
  id: idColumn(),
  phase_id: fkColumn('phase_id').references(() => phases.id, { onDelete: 'cascade' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'cascade' }),
  index: integer('index').notNull(),
  name: varchar('name', { length: 96 }).notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  settings: jsonb('settings').notNull().default({}),
  ...timestamps(),
}, (t) => [
  uniqueIndex('rounds_phase_index_idx').on(t.phase_id, t.index),
  index('rounds_division_id_idx').on(t.division_id),
]);

export const brackets = pgTable('brackets', {
  id: idColumn(),
  phase_id: fkColumn('phase_id').references(() => phases.id, { onDelete: 'cascade' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 96 }).notNull(),
  type: varchar('type', { length: 32 }).notNull(),
  state: jsonb('state').notNull().default({}),
  ...timestamps(),
}, (t) => [
  index('brackets_phase_id_idx').on(t.phase_id),
  index('brackets_division_id_idx').on(t.division_id),
]);

export const bracketNodes = pgTable('bracket_nodes', {
  id: idColumn(),
  bracket_id: fkColumn('bracket_id').notNull().references(() => brackets.id, { onDelete: 'cascade' }),
  round_id: fkColumn('round_id').references(() => rounds.id, { onDelete: 'set null' }),
  index: integer('index').notNull(),
  next_node_id: fkColumn('next_node_id'),
  loser_next_node_id: fkColumn('loser_next_node_id'),
  state: jsonb('state').notNull().default({}),
  ...timestamps(),
}, (t) => [uniqueIndex('bracket_nodes_bracket_index_idx').on(t.bracket_id, t.index)]);

export const lobbies = pgTable('lobbies', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  round_id: fkColumn('round_id').references(() => rounds.id, { onDelete: 'set null' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 96 }).notNull(),
  externalId: varchar('external_id', { length: 64 }),
  status: varchar('status', { length: 24 }).notNull().default('scheduled'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  settings: jsonb('settings').notNull().default({}),
  /** Read from `settings` by the database, to filter by it. */
  bracket_node_id: fkColumn('bracket_node_id').generatedAlwaysAs(
    sql`case when settings->>'bracket_node_id' ~ '^[0-9]{1,18}$' then (settings->>'bracket_node_id')::bigint end`,
  ),
  ...timestamps(),
}, (t) => [
  index('lobbies_edition_id_idx').on(t.edition_id),
  index('lobbies_bracket_node_id_idx').on(t.bracket_node_id),
  index('lobbies_division_id_idx').on(t.division_id),
  index('lobbies_status_scheduled_at_idx').on(t.status, t.scheduledAt),
]);

/** Kept by a trigger from `lobbies.settings.team_ids`: read them here, write them there. */
export const lobbyTeams = pgTable('lobby_teams', {
  lobby_id: fkColumn('lobby_id').notNull().references(() => lobbies.id, { onDelete: 'cascade' }),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.lobby_id, t.team_id] }), index('lobby_teams_team_id_idx').on(t.team_id)]);

/** Kept by a trigger from the referee, streamer and caster ids of `lobbies.settings`. */
export const lobbyStaff = pgTable('lobby_staff', {
  lobby_id: fkColumn('lobby_id').notNull().references(() => lobbies.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 16 }).notNull(),
}, (t) => [primaryKey({ columns: [t.lobby_id, t.role, t.user_id] }), index('lobby_staff_user_id_idx').on(t.user_id)]);

export const matches = pgTable('matches', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  round_id: fkColumn('round_id').references(() => rounds.id, { onDelete: 'set null' }),
  division_id: fkColumn('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  bracket_node_id: fkColumn('bracket_node_id').references(() => bracketNodes.id, { onDelete: 'set null' }),
  lobby_id: fkColumn('lobby_id').references(() => lobbies.id, { onDelete: 'set null' }),
  home_team_id: fkColumn('home_team_id').references(() => teams.id, { onDelete: 'set null' }),
  away_team_id: fkColumn('away_team_id').references(() => teams.id, { onDelete: 'set null' }),
  winner_team_id: fkColumn('winner_team_id').references(() => teams.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 24 }).notNull().default('scheduled'),
  bestOf: integer('best_of'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  result: jsonb('result').notNull().default({}),
  ...timestamps(),
}, (t) => [
  index('matches_edition_id_idx').on(t.edition_id),
  index('matches_division_id_idx').on(t.division_id),
  index('matches_round_id_idx').on(t.round_id),
]);

export const teamScores = pgTable('team_scores', {
  match_id: fkColumn('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  score: integer('score').notNull().default(0),
  won: boolean('won').notNull().default(false),
  details: jsonb('details').notNull().default({}),
  ...timestamps(),
}, (t) => [primaryKey({ columns: [t.match_id, t.team_id] })]);

export const matchScores = pgTable('match_scores', {
  id: idColumn(),
  match_id: fkColumn('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  beatmap_id: fkColumn('beatmap_id'),
  index: integer('index').notNull(),
  team_id: fkColumn('team_id').references(() => teams.id, { onDelete: 'set null' }),
  score: integer('score').notNull().default(0),
  mods: jsonb('mods').notNull().default([]),
  won: boolean('won').notNull().default(false),
  details: jsonb('details').notNull().default({}),
  ...timestamps(),
}, (t) => [uniqueIndex('match_scores_match_index_team_idx').on(t.match_id, t.index, t.team_id)]);

export const playerScores = pgTable('player_scores', {
  id: idColumn(),
  match_score_id: fkColumn('match_score_id').notNull().references(() => matchScores.id, { onDelete: 'cascade' }),
  player_id: fkColumn('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  score: integer('score').notNull().default(0),
  accuracy: integer('accuracy'),
  combo: integer('combo'),
  statistics: jsonb('statistics').notNull().default({}),
  ...timestamps(),
}, (t) => [uniqueIndex('player_scores_match_score_player_idx').on(t.match_score_id, t.player_id)]);

export const refereeReleases = pgTable('referee_releases', {
  id: idColumn(),
  match_id: fkColumn('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  referee_id: fkColumn('referee_id').references(() => users.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 24 }).notNull().default('draft'),
  payload: jsonb('payload').notNull().default({}),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  notes: text('notes'),
  ...timestamps(),
}, (t) => [uniqueIndex('referee_releases_match_idx').on(t.match_id)]);

export const competitionSchema = { rounds, brackets, bracketNodes, lobbies, matches, teamScores, matchScores, playerScores, refereeReleases };
