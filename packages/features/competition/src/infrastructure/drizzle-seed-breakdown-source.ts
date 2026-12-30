import type { Database } from '@osutourney/database';
import { lobbies, matches, matchScores, playerScores, rounds } from '@osutourney/database/competition';
import { asc, eq, inArray } from 'drizzle-orm';
import type { SeedBreakdownSource } from '../domain/seed-breakdown-source.js';
import { editionRoundScope, type CompetitionSources } from './sources.js';

export function createSeedBreakdownSource(db: Database, sources: CompetitionSources): SeedBreakdownSource {
  const playersWithUsers = async (editionId: number) => {
    const players = await sources.players(db, editionId);
    const users = new Map((await sources.users(db, players.map((row) => row.user_id))).map((row) => [row.id, row]));
    return players.flatMap((player) => {
      const user = users.get(player.user_id);
      return user ? [{ player, user }] : [];
    });
  };

  return {
    async editionRows(editionId) {
      const scope = await editionRoundScope(db, sources, editionId);
      const [rounds_, teams, players, pools] = await Promise.all([
        db.select().from(rounds).where(scope.where).orderBy(asc(rounds.index), asc(rounds.id)),
        sources.teams(db, editionId),
        playersWithUsers(editionId),
        sources.editionPools(db, editionId),
      ]);
      const maps = await sources.poolBeatmaps(db, pools.map((pool) => pool.id));
      return {
        roundRows: rounds_.map((round) => ({
          round, division: scope.divisionRows.find((row) => row.id === round.division_id) ?? null,
        })),
        teamRows: teams.map(({ id, name, logoUrl, countries, seed }) => ({ id, name, logoUrl, countries, seed })),
        playerRows: players.map(({ player, user }) => ({
          player_id: player.id, team_id: player.team_id, osu_id: user.osuId, username: user.username,
          avatar_url: user.avatarUrl, country: player.country, rank: player.rank,
        })),
        poolRows: maps.flatMap((map) => {
          const pool = pools.find((row) => row.id === map.mappool_id);
          return pool ? [{
            round_id: pool.round_id, mappool_id: pool.id, osuBeatmapId: map.osuBeatmapId,
            slot: map.slot, title: map.title, artist: map.artist, difficulty: map.difficulty,
          }] : [];
        }),
      };
    },
    async resultRows(editionId, roundIds) {
      const inRounds = inArray(lobbies.round_id, roundIds);
      const [lobbyRows, scoreRows, playerScoreRows, players] = await Promise.all([
        db.select({ id: lobbies.id, round_id: lobbies.round_id, settings: lobbies.settings }).from(lobbies).where(inRounds),
        db.select({
          lobby_id: matches.lobby_id, index: matchScores.index, team_id: matchScores.team_id,
          score: matchScores.score, details: matchScores.details,
        }).from(matchScores)
          .innerJoin(matches, eq(matches.id, matchScores.match_id))
          .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id)).where(inRounds),
        db.select({
          lobby_id: matches.lobby_id, index: matchScores.index, player_id: playerScores.player_id,
          score: playerScores.score, details: matchScores.details,
        }).from(playerScores)
          .innerJoin(matchScores, eq(matchScores.id, playerScores.match_score_id))
          .innerJoin(matches, eq(matches.id, matchScores.match_id))
          .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id))
          .where(inRounds),
        playersWithUsers(editionId),
      ]);
      const osuIds = new Map(players.map(({ player, user }) => [player.id, user.osuId]));
      return {
        lobbyRows,
        scoreRows,
        playerScoreRows: playerScoreRows.flatMap(({ player_id, ...row }) => (
          osuIds.has(player_id) ? [{ ...row, osu_id: osuIds.get(player_id)! }] : []
        )),
      };
    },
  };
}
