import {
  beatmaps, divisions, lobbies, mappools, matches, matchScores, phases, players, playerScores, rounds, teams, users,
  type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { roundEditionScope } from '../application/edition-scope.js';
import type { SeedBreakdownSource } from '../domain/seed-breakdown-source.js';

export function createSeedBreakdownSource(db: Database): SeedBreakdownSource {
  return {
    async editionRows(editionId) {
      const [roundRows, teamRows, playerRows, poolRows] = await Promise.all([
        db.select({ round: rounds, division: divisions }).from(rounds)
          .leftJoin(phases, eq(rounds.phase_id, phases.id))
          .leftJoin(divisions, eq(rounds.division_id, divisions.id))
          .where(roundEditionScope(editionId)).orderBy(asc(rounds.index), asc(rounds.id)),
        db.select({
          id: teams.id, name: teams.name, logoUrl: teams.logoUrl, countries: teams.countries, seed: teams.seed,
        }).from(teams).where(eq(teams.edition_id, editionId)),
        db.select({
          player_id: players.id, team_id: players.team_id, osu_id: users.osuId, username: users.username,
          avatar_url: users.avatarUrl, country: players.country, rank: players.rank,
        }).from(players).innerJoin(users, eq(players.user_id, users.id))
          .where(eq(players.edition_id, editionId)).orderBy(asc(players.id)),
        db.select({
          round_id: mappools.round_id, mappool_id: beatmaps.mappool_id, osuBeatmapId: beatmaps.osuBeatmapId,
          slot: beatmaps.slot, title: beatmaps.title, artist: beatmaps.artist, difficulty: beatmaps.difficulty,
        }).from(beatmaps).innerJoin(mappools, eq(beatmaps.mappool_id, mappools.id))
          .where(eq(mappools.edition_id, editionId)).orderBy(asc(beatmaps.index), asc(beatmaps.id)),
      ]);
      return { roundRows, teamRows, playerRows, poolRows };
    },
    async resultRows(editionId, roundIds) {
      const inRounds = inArray(lobbies.round_id, roundIds);
      const [lobbyRows, scoreRows, playerScoreRows] = await Promise.all([
        db.select({ id: lobbies.id, round_id: lobbies.round_id, settings: lobbies.settings }).from(lobbies).where(inRounds),
        db.select({
          lobby_id: matches.lobby_id, index: matchScores.index, team_id: matchScores.team_id,
          score: matchScores.score, details: matchScores.details,
        }).from(matchScores)
          .innerJoin(matches, eq(matches.id, matchScores.match_id))
          .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id)).where(inRounds),
        db.select({
          lobby_id: matches.lobby_id, index: matchScores.index, osu_id: users.osuId,
          score: playerScores.score, details: matchScores.details,
        }).from(playerScores)
          .innerJoin(matchScores, eq(matchScores.id, playerScores.match_score_id))
          .innerJoin(matches, eq(matches.id, matchScores.match_id))
          .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id))
          .innerJoin(players, eq(players.id, playerScores.player_id))
          .innerJoin(users, eq(users.id, players.user_id))
          .where(and(inRounds, eq(players.edition_id, editionId))),
      ]);
      return { lobbyRows, scoreRows, playerScoreRows };
    },
  };
}
