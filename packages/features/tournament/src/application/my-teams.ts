import { parseUserId } from '@osutourney/contracts';
import { editions, players, teams, tournaments, type Database } from '@osutourney/database';
import { desc, eq } from 'drizzle-orm';

/** Competition teams the user plays on, with enough edition context to render a card. */
export async function listMyTeamCards(db: Database, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) return [];
  const rows = await db
    .select({ team: teams, edition: editions, tournament: tournaments })
    .from(players)
    .innerJoin(teams, eq(teams.id, players.team_id))
    .innerJoin(editions, eq(editions.id, teams.edition_id))
    .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
    .where(eq(players.user_id, uid))
    .orderBy(desc(editions.createdAt));

  return rows.map(({ team, edition, tournament }) => ({
    id: team.id,
    team_id: team.id,
    name: team.name,
    logo_url: team.logoUrl,
    tournament_id: tournament.id,
    tournament_name: tournament.name,
    edition_id: edition.id,
    edition_name: edition.name,
    status: edition.status,
    gamemode: edition.gamemode,
    team_size: edition.teamSize,
    min_rank: edition.minRank,
    max_rank: edition.maxRank,
    is_captain: team.captain_id === uid,
  }));
}
