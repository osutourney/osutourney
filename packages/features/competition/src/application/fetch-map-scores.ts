import {
  rankingMetricFromWinCondition,
  rankingValueFromPlayerLine,
  type RankingMetric,
} from '@osutourney/rules/mod-score';
import type { OsuMatchFetcher } from '../domain/index.js';
import { mapOsuClientMatchToPayload } from './map-osu-match.js';

export type FetchedMapScore = {
  /** osu! id of the game the score comes from. */
  gameId: string;
  osuId: string;
  /** Ranking value for the lobby win condition (missing → 0). */
  score: number;
  accuracy?: number;
  maxCombo?: number;
  /** Hit counts: count300, count100, count50, misses. */
  statistics?: Record<string, unknown>;
  startedAt?: string;
  finishedAt?: string;
  mods: string[];
  team?: string;
  username?: string;
};

/**
 * Fetch osu! API match and return ranking values for the latest game
 * (optionally filtered by beatmap id). Empty while osu! has not published that game:
 * another map, or a game already counted, never stands in for it.
 *
 * Ranking metric (score / accuracy / combo / score_v2 — or Bancho-style Score…):
 * use that metric for standings; if the field is absent → **0**.
 * This is independent of Bancho lobby `!mp set` scoremode.
 */
export async function fetchLatestMapScores(
  fetcher: OsuMatchFetcher,
  mpId: string,
  opts?: {
    beatmapId?: string;
    winCondition?: string;
    /** Games already counted: the same map can be played more than once. */
    countedGameIds?: ReadonlySet<string>;
  },
): Promise<FetchedMapScore[]> {
  const raw = await fetcher.getMatch(mpId);
  const payload = mapOsuClientMatchToPayload(raw, mpId);
  const game = [...payload.games].reverse().find((row) =>
    !opts?.countedGameIds?.has(String(row.id))
    && (!opts?.beatmapId || String(row.beatmap_id) === String(opts.beatmapId)));
  if (!game) return [];

  const metric: RankingMetric = rankingMetricFromWinCondition(opts?.winCondition ?? 'Score');

  return game.scores.map((row) => {
    const accuracy = row.accuracy;
    const maxCombo = row.max_combo;
    return {
      gameId: String(game.id),
      osuId: String(row.user_id),
      score: rankingValueFromPlayerLine(metric, {
        score: row.score,
        accuracy,
        maxCombo,
      }),
      accuracy,
      maxCombo,
      statistics: row.statistics,
      startedAt: game.start_time,
      finishedAt: game.end_time,
      mods: Array.isArray(row.mods) ? row.mods.map(String) : [],
    };
  });
}
