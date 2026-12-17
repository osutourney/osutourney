import { bigint, timestamp } from 'drizzle-orm/pg-core';

export const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Domain primary key — bigint identity (public id = PK). */
export const idColumn = () =>
  bigint('id', { mode: 'number' }).generatedByDefaultAsIdentity().primaryKey();

/** Domain foreign key column (nullable by default; chain `.notNull()` as needed). */
export const fkColumn = (name: string) => bigint(name, { mode: 'number' });
