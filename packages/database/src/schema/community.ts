import { type AnyPgColumn, index, pgTable, smallint, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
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

export const communitySchema = { comments, votes };
