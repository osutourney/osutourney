import { type AnyPgColumn, boolean, index, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { lobbies } from './competition.js';
import { editions } from './edition.js';
import { users } from './identity.js';

/**
 * Threads and votes about anything: `subjectType` and `subjectKey` name it, and the module that
 * owns that type decides who reads and writes.
 */
export const comments = pgTable('comments', {
  id: idColumn(),
  subjectType: varchar('subject_type', { length: 32 }).notNull(),
  subjectKey: varchar('subject_key', { length: 96 }).notNull(),
  parent_id: fkColumn('parent_id').references((): AnyPgColumn => comments.id, { onDelete: 'cascade' }),
  author_id: fkColumn('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  /** 1–5 stars, only on subjects that are reviews. */
  rating: smallint('rating'),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  /** Unused: hiding was removed. Kept so no release drops data while it rolls out. */
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [
  index('comments_subject_idx').on(t.subjectType, t.subjectKey, t.createdAt),
  index('comments_author_id_idx').on(t.author_id),
]);

export const votes = pgTable('votes', {
  id: idColumn(),
  subjectType: varchar('subject_type', { length: 32 }).notNull(),
  subjectKey: varchar('subject_key', { length: 96 }).notNull(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  value: smallint('value').notNull(),
  ...timestamps(),
}, (t) => [uniqueIndex('votes_subject_user_idx').on(t.subjectType, t.subjectKey, t.user_id)]);

/** Editions whose survey already went out (or predate surveys): each is surveyed once. */
export const editionSurveys = pgTable('edition_surveys', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  ...timestamps(),
}, (t) => [uniqueIndex('edition_surveys_edition_idx').on(t.edition_id)]);

/** Who was asked for a review of an edition: never twice. */
export const surveyInvites = pgTable('survey_invites', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ...timestamps(),
}, (t) => [uniqueIndex('survey_invites_edition_user_idx').on(t.edition_id, t.user_id)]);

/** A team, a player (by user) or a match someone wants to hear about. */
export const follows = pgTable('follows', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetType: varchar('target_type', { length: 8 }).notNull(),
  target_id: fkColumn('target_id').notNull(),
  ...timestamps(),
}, (t) => [
  uniqueIndex('follows_user_target_idx').on(t.user_id, t.targetType, t.target_id),
  index('follows_target_idx').on(t.targetType, t.target_id),
]);

/** What a follower was last told about a match or qualifier lobby, so nothing is said twice. */
export const followStates = pgTable('follow_states', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  itemKey: varchar('item_key', { length: 32 }).notNull(),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  remindedFor: timestamp('reminded_for', { withTimezone: true }),
  resultSent: boolean('result_sent').notNull().default(false),
  ...timestamps(),
}, (t) => [uniqueIndex('follow_states_user_item_idx').on(t.user_id, t.itemKey)]);

/**
 * A place of a staff member on a lobby, as they were last told about it. `state`: `assigned`,
 * `asked` (moved, waiting for an answer), `confirmed`, `open` (given up, not announced yet),
 * `posted` (announced, waiting for someone to take it), `covered` (taken, the host not told yet).
 */
export const staffShifts = pgTable('staff_shifts', {
  id: idColumn(),
  lobby_id: fkColumn('lobby_id').notNull().references(() => lobbies.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 16 }).notNull(),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  state: varchar('state', { length: 16 }).notNull().default('assigned'),
  remindedFor: timestamp('reminded_for', { withTimezone: true }),
  ...timestamps(),
}, (t) => [uniqueIndex('staff_shifts_lobby_user_role_idx').on(t.lobby_id, t.user_id, t.role)]);

/** Events staff announce on an edition, with what the Discord server was last told about each. */
export const editionEvents = pgTable('edition_events', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  kind: varchar('kind', { length: 24 }).notNull().default('custom'),
  title: varchar('title', { length: 100 }).notNull(),
  description: text('description').notNull().default(''),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  status: varchar('status', { length: 16 }).notNull().default('scheduled'),
  audience: varchar('audience', { length: 16 }).notNull().default('followers'),
  links: jsonb('links').notNull().default([]),
  published: boolean('published').notNull().default(true),
  created_by: fkColumn('created_by').references(() => users.id, { onDelete: 'set null' }),
  discordGuildId: varchar('discord_guild_id', { length: 32 }),
  discordEventId: varchar('discord_event_id', { length: 32 }),
  /** What the Discord event was last written from; differs while it is out of date. */
  discordSynced: text('discord_synced'),
  discordError: text('discord_error'),
  /** Channel where the event is announced, and the role mentioned there. */
  discordChannelId: varchar('discord_channel_id', { length: 32 }),
  discordRoleId: varchar('discord_role_id', { length: 32 }),
  /** What that channel already heard. */
  announced: jsonb('announced'),
  ...timestamps(),
}, (t) => [
  index('edition_events_edition_idx').on(t.edition_id, t.startsAt),
  index('edition_events_starts_at_idx').on(t.startsAt),
]);

export const communitySchema = { comments, votes, editionSurveys, surveyInvites, follows, followStates, staffShifts, editionEvents };
