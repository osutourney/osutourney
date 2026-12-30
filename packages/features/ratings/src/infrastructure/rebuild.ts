/** Reads the whole match history and writes the ratings it implies. */
import type { Database, DbPair } from '@osutourney/database';
import { matches, matchScores, playerScores } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { playerRatings, ratingChanges } from '@osutourney/database/ratings';
import { players, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { rateMatches, tournamentWeight, type RatedMatch, type Standing } from '../domain/engine.js';

/** Editions whose results count. */
export const RATED_EDITIONS = ['active', 'completed', 'archived'];
const CHUNK = 500;

async function editionWeights(db: Database): Promise<Map<number, number>> {
  const [editionRows, playerCounts, teamCounts, stars] = await Promise.all([
    db.select({ id: editions.id, verifiedAt: tournaments.verifiedAt }).from(editions)
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(inArray(editions.status, RATED_EDITIONS)),
    db.select({ id: players.edition_id, value: sql<number>`count(*)::int` }).from(players).groupBy(players.edition_id),
    db.select({ id: teams.edition_id, value: sql<number>`count(*)::int` }).from(teams).groupBy(teams.edition_id),
    db.select({
      id: mappools.edition_id,
      value: sql<number>`coalesce(avg(coalesce(${beatmaps.starRatingMods}, ${beatmaps.starRating})), 0)::float8`,
    }).from(mappools).innerJoin(beatmaps, eq(beatmaps.mappool_id, mappools.id)).groupBy(mappools.edition_id),
  ]);
  const of = (rows: Array<{ id: number | null; value: number }>) => new Map(rows.map((row) => [row.id!, Number(row.value)]));
  const [playersOf, teamsOf, starsOf] = [of(playerCounts), of(teamCounts), of(stars)];
  return new Map(editionRows.map((edition) => [edition.id, tournamentWeight({
    players: playersOf.get(edition.id) ?? 0,
    teams: teamsOf.get(edition.id) ?? 0,
    averageStars: starsOf.get(edition.id) ?? 0,
    verified: edition.verifiedAt != null,
  })]));
}

/** Finished matches with a winner and scores from both sides. Forfeits have no scores. */
export async function matchHistory(db: Database): Promise<RatedMatch[]> {
  const weights = await editionWeights(db);
  const rows = await db.select({
    matchId: matches.id,
    editionId: matches.edition_id,
    winnerId: matches.winner_team_id,
    playedAt: sql<string>`coalesce(${matches.endedAt}, ${matches.scheduledAt}, ${matches.createdAt})`,
    teamId: matchScores.team_id,
    userId: players.user_id,
    score: sql<number>`sum(${playerScores.score})::float8`,
  }).from(matches)
    .innerJoin(editions, eq(editions.id, matches.edition_id))
    .innerJoin(matchScores, eq(matchScores.match_id, matches.id))
    .innerJoin(playerScores, eq(playerScores.match_score_id, matchScores.id))
    .innerJoin(players, eq(players.id, playerScores.player_id))
    .where(and(inArray(editions.status, RATED_EDITIONS), isNotNull(matches.winner_team_id), isNotNull(matchScores.team_id)))
    .groupBy(matches.id, matchScores.team_id, players.user_id);

  const history = new Map<number, RatedMatch>();
  for (const row of rows) {
    const match = history.get(row.matchId) ?? {
      matchId: row.matchId, playedAt: new Date(row.playedAt),
      weight: weights.get(row.editionId) ?? tournamentWeight({ players: 0, teams: 0, averageStars: 0, verified: false }),
      winners: [], losers: [],
    };
    (row.teamId === row.winnerId ? match.winners : match.losers).push({ userId: row.userId, score: Number(row.score) });
    history.set(row.matchId, match);
  }
  return [...history.values()];
}

export async function rebuildRatings(db: DbPair, now = new Date()): Promise<{ players: number; matches: number }> {
  const year = now.getUTCFullYear();
  return db.dbWrite.transaction(async (tx) => {
    // Two workers rebuilding at once would insert the same rows.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ratings'), 0)`);
    const history = await matchHistory(tx as unknown as Database);
    const allTime = rateMatches(history);
    const thisYear = rateMatches(history.filter((match) => match.playedAt.getUTCFullYear() === year));

    const rows = (period: number, standings: Map<number, Standing>) => [...standings].map(([userId, standing]) => ({
      user_id: userId, period, rating: standing.rating, matches: standing.matches, wins: standing.wins,
      lastPlayedAt: standing.lastPlayedAt,
    }));
    await tx.delete(ratingChanges);
    await tx.delete(playerRatings);
    const ratings = [...rows(0, allTime.standings), ...rows(year, thisYear.standings)];
    for (let at = 0; at < ratings.length; at += CHUNK) await tx.insert(playerRatings).values(ratings.slice(at, at + CHUNK));
    const changes = allTime.changes.map(({ matchId, userId, delta, rating, weight }) => (
      { match_id: matchId, user_id: userId, delta, rating, weight }
    ));
    for (let at = 0; at < changes.length; at += CHUNK) await tx.insert(ratingChanges).values(changes.slice(at, at + CHUNK));
    return { players: allTime.standings.size, matches: history.length };
  });
}
