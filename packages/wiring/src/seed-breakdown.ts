import { createSeedBreakdownSource, loadSeedBreakdown } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { competitionSources } from './competition-sources.js';

/** Answers the seed export of stats with what competition computes. */
export const seedBreakdownReader = (db: Database) => (editionId: number, roundId?: number) =>
  loadSeedBreakdown(createSeedBreakdownSource(db, competitionSources), editionId, roundId);
