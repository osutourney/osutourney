import {
  rankingMetricFromWinCondition,
  rankingValueFromPlayerLine,
  type RankingMetric,
} from '@osutourney/contracts';
import type { OsuMatchFetcher } from '../domain/index.js';
import { mapOsuClientMatchToPayload } from './map-osu-match.js';

export type FetchedMapScore = {
  osuId: string;
  /** Ranking value for the lobby win condition (missing → 0). */
  score: number;
  accuracy?: number;
  maxCombo?: number;
  mods: string[];
  team?: string;
  username?: string;
};

/**
 * Fetch osu! API match and return ranking values for the latest game
 * (optionally filtered by beatmap id).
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
  },
): Promise<FetchedMapScore[]> {
  const raw = await fetcher.getMatch(mpId);
  const payload = mapOsuClientMatchToPayload(raw, mpId);
  if (!payload.games.length) return [];

  let game = payload.games[payload.games.length - 1]!;
  if (opts?.beatmapId) {
    const needle = String(opts.beatmapId);
    const match = [...payload.games].reverse().find((row) =>
      row.beatmap_id != null && String(row.beatmap_id) === needle);
    if (match) game = match;
  }

  const metric: RankingMetric = rankingMetricFromWinCondition(opts?.winCondition ?? 'Score');

  return game.scores.map((row) => {
    const accuracy = row.accuracy;
    const maxCombo = row.max_combo;
    return {
      osuId: String(row.user_id),
      score: rankingValueFromPlayerLine(metric, {
        score: row.score,
        accuracy,
        maxCombo,
      }),
      accuracy,
      maxCombo,
      mods: Array.isArray(row.mods) ? row.mods.map(String) : [],
    };
  });
}
