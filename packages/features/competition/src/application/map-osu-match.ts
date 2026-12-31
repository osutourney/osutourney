import type { OsuMatchPayload } from '@osutourney/contracts/competition';
import {
  extractOsuGames,
  extractOsuMatchId,
} from '../domain/osu-match-normalize.js';
import { DomainError } from '@osutourney/domain-kit';

/**
 * Map Nest/osu! client match JSON (events-based) into the normalized import payload
 * consumed by `importOsuScores`.
 */
export function mapOsuClientMatchToPayload(
  raw: unknown,
  matchIdFallback?: string,
): OsuMatchPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw DomainError.invalid('osu match payload must be an object');
  }
  const payload = raw as Record<string, unknown>;

  // Already-normalized shape (games[]) — pass through after id resolution.
  if (Array.isArray(payload.games)) {
    const id = extractOsuMatchId(payload, matchIdFallback);
    return {
      match: { id },
      games: (payload.games as Array<Record<string, unknown>>).map((game, index) => ({
        id: (typeof game.id === 'number' || typeof game.id === 'number') ? game.id : index,
        beatmap_id: (typeof game.beatmap_id === 'string' || typeof game.beatmap_id === 'number')
          ? game.beatmap_id
          : undefined,
        mods: Array.isArray(game.mods) ? game.mods : undefined,
        start_time: typeof game.start_time === 'string' ? game.start_time : undefined,
        end_time: typeof game.end_time === 'string' ? game.end_time : undefined,
        scores: Array.isArray(game.scores)
          ? game.scores.map((score) => {
            const row = score as Record<string, unknown>;
            return {
              user_id: String(row.user_id ?? ''),
              score: Number(row.score ?? 0),
              accuracy: typeof row.accuracy === 'number' ? row.accuracy : undefined,
              max_combo: typeof row.max_combo === 'number' ? row.max_combo : undefined,
              statistics: (row.statistics as Record<string, unknown> | undefined) ?? {},
              mods: Array.isArray(row.mods) ? row.mods : undefined,
            };
          })
          : [],
      })),
    };
  }

  const id = extractOsuMatchId(payload, matchIdFallback);
  const games = extractOsuGames(payload);
  return {
    match: { id },
    games: games.map((game) => ({
      id: game.gameId || game.beatmapId,
      beatmap_id: game.beatmapId,
      start_time: game.startedAt,
      end_time: game.finishedAt,
      scores: game.scores.map((score) => ({
        user_id: score.userId,
        score: score.score,
        accuracy: score.accuracy,
        max_combo: score.maxCombo,
        statistics: score.statistics,
        mods: score.mods,
      })),
    })),
  };
}

/** Best-effort link DTO when teams are unknown (Nest `mapOsuMatchToImportDto`). */
export function mapOsuMatchToLobbyLink(matchId: string, raw: unknown = {}) {
  const payload = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const id = extractOsuMatchId(payload, matchId);
  return {
    replace: false,
    osuLobbyId: id,
    osuLobbyUrl: `https://osu.ppy.sh/matches/${id}`,
    matches: [] as unknown[],
  };
}
