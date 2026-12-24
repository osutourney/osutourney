import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { mappools } from './mappool.js';

/**
 * The reveals module was removed; nothing reads or writes these tables. They stay declared
 * so `db:generate` does not drop what hosts had saved.
 */
export const reveals = pgTable('reveals', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  mappool_id: fkColumn('mappool_id').references(() => mappools.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 128 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('draft'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  settings: jsonb('settings').notNull().default({}),
  ...timestamps(),
}, (t) => [index('reveals_edition_id_idx').on(t.edition_id)]);

export const revealSlides = pgTable('reveal_slides', {
  id: idColumn(),
  reveal_id: fkColumn('reveal_id').notNull().references(() => reveals.id, { onDelete: 'cascade' }),
  index: integer('index').notNull(),
  type: varchar('type', { length: 32 }).notNull(),
  title: text('title'),
  content: jsonb('content').notNull().default({}),
  durationSeconds: integer('duration_seconds'),
  ...timestamps(),
}, (t) => [uniqueIndex('reveal_slides_reveal_index_idx').on(t.reveal_id, t.index)]);

export const revealSchema = { reveals, revealSlides };
