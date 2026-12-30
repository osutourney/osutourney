/** Public reads: the leaderboard and one player's profile. */
import type { Leaderboard, LeaderboardQuery, PlayerProfile } from '@osutourney/contracts/ratings';
import type { Database } from '@osutourney/database';
import { matches, playerScores } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { playerRatings, ratingChanges } from '@osutourney/database/ratings';
import { players, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { DomainError } from '@osutourney/domain-kit';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { decayedRating } from '../domain/engine.js';
import { RATED_EDITIONS } from './rebuild.js';

/** Editions the public sees. */
const PUBLIC_EDITIONS = ['registration', 'screening', 'assignment', ...RATED_EDITIONS];

const CACHE_MS = 60_000;

const person = {
  userId: users.id, osuId: users.osuId, username: users.username,
  avatarUrl: users.avatarUrl, countryCode: users.countryCode,
};

export class ProfileReads {
  private readonly cache = new Map<number, { at: number; rows: Promise<Leaderboard['items']> }>();

  constructor(private readonly db: Database, private readonly now: () => Date = () => new Date()) {}

  async leaderboard(query: LeaderboardQuery): Promise<Leaderboard> {
    const year = this.now().getUTCFullYear();
    const ranked = await this.ranked(query.period === 'year' ? year : 0);
    const start = (query.page - 1) * query.limit;
    return {
      period: query.period, year, total: ranked.length, page: query.page, limit: query.limit,
      items: ranked.slice(start, start + query.limit),
    };
  }

  async profile(osuId: string): Promise<PlayerProfile> {
    const [player] = await this.db.select(person).from(users)
      .where(and(eq(users.osuId, osuId), eq(users.disabled, false))).limit(1);
    if (!player) throw DomainError.notFound('Player not found');
    const year = this.now().getUTCFullYear();
    const [yearRanked, allRanked, played, totals, recent] = await Promise.all([
      this.ranked(year), this.ranked(0),
      this.editionsOf(player.userId), this.totals(player.userId), this.recent(player.userId),
    ]);
    const standing = (rows: Leaderboard['items']) => {
      const row = rows.find((entry) => entry.userId === player.userId);
      return row ? { rating: row.rating, matches: row.matches, wins: row.wins, rank: row.rank } : null;
    };
    return {
      player, year,
      ratings: { year: standing(yearRanked), all: standing(allRanked) },
      stats: { editions: played.length, ...totals },
      editions: played,
      recent,
    };
  }

  /** One read for every visitor of the same minute. */
  private ranked(period: number): Promise<Leaderboard['items']> {
    const at = this.now().getTime();
    const cached = this.cache.get(period);
    if (cached && at - cached.at < CACHE_MS) return cached.rows;
    const rows = this.rank(period);
    this.cache.set(period, { at, rows });
    rows.catch(() => this.cache.delete(period));
    return rows;
  }

  /** Decay depends on the day, so it is applied and ordered here, not stored. */
  private async rank(period: number): Promise<Leaderboard['items']> {
    const rows = await this.db.select({
      ...person, rating: playerRatings.rating, matches: playerRatings.matches,
      wins: playerRatings.wins, lastPlayedAt: playerRatings.lastPlayedAt,
    }).from(playerRatings).innerJoin(users, eq(users.id, playerRatings.user_id))
      .where(and(eq(playerRatings.period, period), eq(users.disabled, false)));
    const now = this.now();
    return rows
      .map(({ lastPlayedAt, ...row }) => ({ ...row, rating: Math.round(decayedRating(row.rating, lastPlayedAt, now)) }))
      .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.userId - b.userId)
      .map((row, index) => ({ ...row, rank: index + 1 }));
  }

  private async editionsOf(userId: number): Promise<PlayerProfile['editions']> {
    return this.db.select({
      tournamentId: tournaments.id, tournamentName: tournaments.name,
      editionId: editions.id, editionName: editions.name,
      teamId: teams.id, teamName: teams.name,
    }).from(players)
      .innerJoin(editions, eq(editions.id, players.edition_id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .leftJoin(teams, eq(teams.id, players.team_id))
      .where(and(eq(players.user_id, userId), inArray(editions.status, PUBLIC_EDITIONS)))
      .orderBy(desc(editions.id));
  }

  private async totals(userId: number) {
    const [row] = await this.db.select({
      maps: sql<number>`count(*)::int`,
      score: sql<number>`coalesce(avg(${playerScores.score}), 0)::float8`,
      // Stored in millionths.
      accuracy: sql<number | null>`(avg(${playerScores.accuracy}) / 10000)::float8`,
    }).from(playerScores)
      .innerJoin(players, eq(players.id, playerScores.player_id))
      .innerJoin(editions, eq(editions.id, players.edition_id))
      .where(and(eq(players.user_id, userId), inArray(editions.status, RATED_EDITIONS)));
    return {
      maps: Number(row?.maps ?? 0),
      averageScore: Math.round(Number(row?.score ?? 0)),
      averageAccuracy: row?.accuracy == null ? null : Math.round(Number(row.accuracy) * 100) / 100,
    };
  }

  private async recent(userId: number): Promise<PlayerProfile['recent']> {
    const rows = await this.db.select({
      matchId: matches.id, editionId: matches.edition_id,
      homeId: matches.home_team_id, awayId: matches.away_team_id,
      playedAt: sql<string | null>`coalesce(${matches.endedAt}, ${matches.scheduledAt})`,
      tournamentId: tournaments.id, tournamentName: tournaments.name,
      delta: ratingChanges.delta, rating: ratingChanges.rating, weight: ratingChanges.weight,
    }).from(ratingChanges)
      .innerJoin(matches, eq(matches.id, ratingChanges.match_id))
      .innerJoin(editions, eq(editions.id, matches.edition_id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(ratingChanges.user_id, userId))
      .orderBy(sql`coalesce(${matches.endedAt}, ${matches.scheduledAt}, ${matches.createdAt}) desc`)
      .limit(20);
    const ids = [...new Set(rows.flatMap((row) => [row.homeId, row.awayId]).filter((id): id is number => id != null))];
    const names = new Map(ids.length
      ? (await this.db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, ids)))
        .map((team) => [team.id, team.name] as const)
      : []);
    return rows.map(({ homeId, awayId, playedAt, ...row }) => ({
      ...row,
      matchup: `${names.get(homeId!) ?? '?'} vs ${names.get(awayId!) ?? '?'}`,
      won: row.delta > 0,
      delta: Math.round(row.delta * 10) / 10,
      rating: Math.round(row.rating),
      playedAt: playedAt ? new Date(playedAt).toISOString() : null,
    }));
  }
}
