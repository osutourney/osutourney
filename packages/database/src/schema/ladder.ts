import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { divisions, editions } from './edition.js';
import { teams } from './roster.js';

export const editionPlacements = pgTable('edition_placements', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  team_id: fkColumn('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  division_id: fkColumn('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  position: integer('position'),
  points: integer('points').notNull().default(0),
  metadata: jsonb('metadata').notNull().default({}),
  ...timestamps(),
}, (table) => [
  uniqueIndex('edition_placements_edition_team_idx').on(table.edition_id, table.team_id),
  index('edition_placements_division_id_idx').on(table.division_id),
]);

export const editionMovements = pgTable('edition_movements', {
  id: idColumn(),
  from_edition_id: fkColumn('from_edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  to_edition_id: fkColumn('to_edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  franchise_id: fkColumn('franchise_id').notNull(),
  from_division_id: fkColumn('from_division_id').references(() => divisions.id, { onDelete: 'set null' }),
  to_division_id: fkColumn('to_division_id').references(() => divisions.id, { onDelete: 'set null' }),
  type: varchar('type', { length: 16 }).notNull(),
  reason: text('reason'),
  effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb('metadata').notNull().default({}),
  ...timestamps(),
}, (table) => [
  uniqueIndex('edition_movements_editions_franchise_idx').on(table.from_edition_id, table.to_edition_id, table.franchise_id),
]);

export const ladderSchema = { editionPlacements, editionMovements };
