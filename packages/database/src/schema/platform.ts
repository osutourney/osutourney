import { bigint, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { idColumn } from './common.js';

export const processedEvents = pgTable('processed_events', {
  event_id: varchar('event_id', { length: 128 }).primaryKey(),
  jobName: text('job_name').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  region: varchar('region', { length: 64 }),
});

export const versionedEntities = pgTable('versioned_entities', {
  id: idColumn(),
  name: text('name').notNull(),
  version: bigint('version', { mode: 'number' }).notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('versioned_entities_name_idx').on(table.name)]);

export const platformSchema = { processedEvents, versionedEntities };
