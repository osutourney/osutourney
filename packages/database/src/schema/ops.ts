import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { users } from './identity.js';
import { tournaments } from './tournament.js';

export const auditLogs = pgTable('audit_logs', {
  id: idColumn(),
  actor_id: fkColumn('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 128 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: varchar('entity_id', { length: 128 }),
  before: jsonb('before'),
  after: jsonb('after'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('audit_logs_entity_idx').on(t.entityType, t.entityId)]);

export const domainEvents = pgTable('domain_events', {
  id: idColumn(),
  aggregateType: varchar('aggregate_type', { length: 64 }).notNull(),
  aggregateId: varchar('aggregate_id', { length: 128 }).notNull(),
  type: varchar('type', { length: 128 }).notNull(),
  version: integer('version').notNull(),
  payload: jsonb('payload').notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('domain_events_aggregate_version_idx').on(t.aggregateType, t.aggregateId, t.version),
  index('domain_events_unpublished_idx').on(t.type, t.id).where(sql`${t.publishedAt} is null`),
]);

export const jobRuns = pgTable('job_runs', {
  id: idColumn(),
  jobName: varchar('job_name', { length: 128 }).notNull(),
  jobId: varchar('job_id', { length: 128 }),
  status: varchar('status', { length: 24 }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  input: jsonb('input').notNull().default({}),
  output: jsonb('output'),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [index('job_runs_job_name_idx').on(t.jobName)]);

export const notifications = pgTable('notifications', {
  id: idColumn(),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'cascade' }),
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 64 }).notNull(),
  channel: varchar('channel', { length: 32 }).notNull(),
  payload: jsonb('payload').notNull(),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  readAt: timestamp('read_at', { withTimezone: true }),
  deliveryNote: text('delivery_note'),
  ...timestamps(),
}, (t) => [index('notifications_user_id_idx').on(t.user_id)]);

export const platformMembers = pgTable('platform_members', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 32 }).notNull(),
  permissions: jsonb('permissions').notNull().default([]),
  active: boolean('active').notNull().default(true),
  ...timestamps(),
}, (t) => [uniqueIndex('platform_members_user_idx').on(t.user_id)]);

export const platformRequests = pgTable('platform_requests', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tournament_id: fkColumn('tournament_id').references(() => tournaments.id, { onDelete: 'set null' }),
  type: varchar('type', { length: 48 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('pending'),
  payload: jsonb('payload').notNull().default({}),
  resolution: jsonb('resolution'),
  reviewed_by: fkColumn('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [index('platform_requests_status_idx').on(t.status)]);

export const contributors = pgTable('contributors', {
  id: idColumn(),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  edition_id: fkColumn('edition_id').references(() => editions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 96 }).notNull(),
  roles: jsonb('roles').notNull().default([]),
  links: jsonb('links').notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps(),
});

export const stagingAccess = pgTable('staging_access', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  granted_by: fkColumn('granted_by').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [index('staging_access_user_id_idx').on(t.user_id)]);

/** Support requests opened by a community's staff. */
export const supportTickets = pgTable('support_tickets', {
  id: idColumn(),
  guild_id: varchar('guild_id', { length: 32 }).notNull(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subject: varchar('subject', { length: 160 }).notNull(),
  category: varchar('category', { length: 24 }).notNull().default('other'),
  status: varchar('status', { length: 16 }).notNull().default('open'),
  ...timestamps(),
}, (t) => [index('support_tickets_guild_status_idx').on(t.guild_id, t.status)]);

export const supportTicketMessages = pgTable('support_ticket_messages', {
  id: idColumn(),
  ticket_id: fkColumn('ticket_id').notNull().references(() => supportTickets.id, { onDelete: 'cascade' }),
  user_id: fkColumn('user_id').references(() => users.id, { onDelete: 'set null' }),
  fromSupport: boolean('from_support').notNull().default(false),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('support_ticket_messages_ticket_idx').on(t.ticket_id)]);

export const opsSchema = {
  auditLogs, domainEvents, jobRuns, notifications, platformMembers, platformRequests, contributors, stagingAccess,
  supportTickets, supportTicketMessages,
};
