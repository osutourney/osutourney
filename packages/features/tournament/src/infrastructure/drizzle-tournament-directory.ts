import type { Database } from '@osutourney/database';
import { tournaments } from '@osutourney/database/tournament';
import { and, asc, eq, ilike, inArray } from 'drizzle-orm';
import type { TournamentDirectoryReader } from '../domain/tournament-directory.js';

/** What the directory asks the modules that own editions, rounds and people. */
export type DirectorySources = Omit<TournamentDirectoryReader, 'listPublicTournaments' | 'listTournaments'> & {
  /** Tournaments with at least one edition that is not a draft. */
  listPublicTournamentIds(): Promise<number[]>;
};

export function createTournamentDirectoryReader(db: Database, sources: DirectorySources): TournamentDirectoryReader {
  const { listPublicTournamentIds, ...others } = sources;
  return {
    ...others,
    async listPublicTournaments(filter) {
      const ids = await listPublicTournamentIds();
      if (!ids.length) return [];
      const filters = [eq(tournaments.active, true), inArray(tournaments.id, ids)];
      if (filter.guild_id) filters.push(eq(tournaments.main_guild_id, filter.guild_id));
      if (filter.name) filters.push(ilike(tournaments.name, `%${filter.name}%`));
      return db.select().from(tournaments).where(and(...filters)).orderBy(asc(tournaments.name));
    },
    async listTournaments(ids) {
      return ids.length === 0 ? [] : db.select().from(tournaments).where(inArray(tournaments.id, ids));
    },
  };
}
