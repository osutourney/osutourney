import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { users } from './identity.js';
import { teams } from './roster.js';

export const teamSheets = pgTable('team_sheets', {
  id: idColumn(),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 128 }).notNull(),
  content: jsonb('content').notNull().default({}),
  version: integer('version').notNull().default(1),
  published: boolean('published').notNull().default(false),
  ...timestamps(),
}, (t) => [uniqueIndex('team_sheets_team_name_idx').on(t.team_id, t.name)]);

export const teamWorkspaces = pgTable('team_workspaces', {
  id: idColumn(),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  slug: varchar('slug', { length: 64 }).notNull(),
  settings: jsonb('settings').notNull().default({}),
  ...timestamps(),
}, (t) => [uniqueIndex('team_workspaces_team_idx').on(t.team_id), uniqueIndex('team_workspaces_slug_idx').on(t.slug)]);

export const userAvailabilities = pgTable('user_availabilities', {
  id: idColumn(),
  /** NULL = global profile availability (product default). */
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  timezone: varchar('timezone', { length: 64 }),
  recurrence: jsonb('recurrence').notNull().default({}),
  notes: text('notes'),
  ...timestamps(),
}, (t) => [
  index('user_availabilities_edition_user_idx').on(t.edition_id, t.user_id),
  uniqueIndex('user_availabilities_user_global_idx')
    .on(t.user_id)
    .where(sql`${t.edition_id} is null`),
]);

export const scheduleRequests = pgTable('schedule_requests', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  team_id: fkColumn('team_id').references(() => teams.id, { onDelete: 'cascade' }),
  requested_by: fkColumn('requested_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 32 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  requestedAt: timestamp('requested_at', { withTimezone: true }),
  payload: jsonb('payload').notNull().default({}),
  resolution: jsonb('resolution').notNull().default({}),
  ...timestamps(),
}, (t) => [index('schedule_requests_edition_id_idx').on(t.edition_id)]);

export const productSchema = { teamSheets, teamWorkspaces, userAvailabilities, scheduleRequests };
