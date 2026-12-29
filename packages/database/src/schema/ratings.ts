/** Derived from match history by `@osutourney/ratings`; safe to delete and rebuild. */
import { doublePrecision, index, integer, pgTable, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { matches } from './competition.js';
import { users } from './identity.js';
import { fkColumn, idColumn, timestamps } from './common.js';

export const playerRatings = pgTable('player_ratings', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** 0 for all time, otherwise the calendar year (UTC). */
  period: integer('period').notNull(),
  rating: doublePrecision('rating').notNull(),
  matches: integer('matches').notNull(),
  wins: integer('wins').notNull(),
  lastPlayedAt: timestamp('last_played_at', { withTimezone: true }),
  ...timestamps(),
}, (t) => [
  uniqueIndex('player_ratings_user_period_idx').on(t.user_id, t.period),
  index('player_ratings_period_idx').on(t.period),
]);

/** What each match did to each player's all-time rating. */
export const ratingChanges = pgTable('rating_changes', {
  id: idColumn(),
  user_id: fkColumn('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  match_id: fkColumn('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  delta: doublePrecision('delta').notNull(),
  rating: doublePrecision('rating').notNull(),
  weight: doublePrecision('weight').notNull(),
  ...timestamps(),
}, (t) => [uniqueIndex('rating_changes_user_match_idx').on(t.user_id, t.match_id)]);

export const ratingsSchema = { playerRatings, ratingChanges };
