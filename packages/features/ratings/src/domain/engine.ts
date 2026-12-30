/**
 * Performance points: an Elo per player, fed by team matches. Pure and deterministic: the same
 * history in the same order always gives the same ratings, so it can be rebuilt after a rule change.
 */
export const START_RATING = 1000;
const BASE_K = 32;
const DAY_MS = 86_400_000;
/** What a match gave or took is worth half this many days after it was played. */
export const HALF_LIFE_DAYS = 365;

export type TournamentFacts = {
  players: number;
  teams: number;
  /** Mean star rating of the edition's pool maps; 0 when unknown. */
  averageStars: number;
  verified: boolean;
};

const ratio = (value: number) => Math.min(1, Math.max(0, value));

/** How much a match of this tournament moves ratings, from 0.6 to 1.6. */
export function tournamentWeight(facts: TournamentFacts): number {
  const weight = 0.6
    + 0.25 * ratio(facts.players / 128)
    + 0.15 * ratio(facts.teams / 32)
    + 0.4 * ratio((facts.averageStars - 4) / 4)
    + (facts.verified ? 0.2 : 0);
  return Math.round(weight * 1000) / 1000;
}

/**
 * Every result fades from the day it happened, gradually, whether or not the player keeps playing.
 * With one half-life for all of them, fading the total since the last match gives the same number
 * as fading each result on its own, so only the total and that date need storing.
 */
export function decayedRating(rating: number, lastPlayedAt: Date | null, now: Date): number {
  if (!lastPlayedAt) return rating;
  const days = Math.max(0, now.getTime() - lastPlayedAt.getTime()) / DAY_MS;
  return START_RATING + (rating - START_RATING) * 0.5 ** (days / HALF_LIFE_DAYS);
}

export type RatedPlayer = { userId: number; score: number };
export type RatedMatch = {
  matchId: number;
  playedAt: Date;
  weight: number;
  winners: RatedPlayer[];
  losers: RatedPlayer[];
};

export type Standing = { rating: number; matches: number; wins: number; lastPlayedAt: Date | null };
export type Change = { matchId: number; userId: number; delta: number; rating: number; weight: number };

export function rateMatches(history: RatedMatch[]): { standings: Map<number, Standing>; changes: Change[] } {
  const standings = new Map<number, Standing>();
  const changes: Change[] = [];
  const ordered = [...history].sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime() || a.matchId - b.matchId);

  for (const match of ordered) {
    if (!match.winners.length || !match.losers.length) continue;
    const current = (userId: number) => {
      const standing = standings.get(userId);
      return standing ? decayedRating(standing.rating, standing.lastPlayedAt, match.playedAt) : START_RATING;
    };
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const winners = mean(match.winners.map((player) => current(player.userId)));
    const losers = mean(match.losers.map((player) => current(player.userId)));
    const expected = 1 / (1 + 10 ** ((losers - winners) / 400));
    const stake = BASE_K * match.weight * (1 - expected);

    const side = (players: RatedPlayer[], won: boolean) => {
      const teamScore = mean(players.map((player) => player.score));
      return players.map((player) => {
        // Who scored more than their team gains more, and loses less.
        const share = teamScore > 0 ? player.score / teamScore : 1;
        const factor = Math.min(1.5, Math.max(0.5, won ? share : 2 - share));
        const delta = (won ? 1 : -1) * stake * factor;
        return { userId: player.userId, won, delta, rating: current(player.userId) + delta };
      });
    };
    // Both sides are computed before either is stored.
    for (const result of [...side(match.winners, true), ...side(match.losers, false)]) {
      const before = standings.get(result.userId);
      standings.set(result.userId, {
        rating: result.rating,
        matches: (before?.matches ?? 0) + 1,
        wins: (before?.wins ?? 0) + (result.won ? 1 : 0),
        lastPlayedAt: match.playedAt,
      });
      changes.push({
        matchId: match.matchId, userId: result.userId,
        delta: result.delta, rating: result.rating, weight: match.weight,
      });
    }
  }
  return { standings, changes };
}
