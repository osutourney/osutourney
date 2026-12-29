import { editions, players, teams, tournaments, type Database } from '@osutourney/database';
import { desc, eq } from 'drizzle-orm';
import type { MyTeamsReader } from '../domain/my-teams.js';

export function createMyTeamsReader(db: Database): MyTeamsReader {
  return {
    teamsOfUser: (userId) => db
      .select({ team: teams, edition: editions, tournament: tournaments })
      .from(players)
      .innerJoin(teams, eq(teams.id, players.team_id))
      .innerJoin(editions, eq(editions.id, teams.edition_id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(players.user_id, userId))
      .orderBy(desc(editions.createdAt)),
  };
}
