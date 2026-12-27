import { asObject } from './team-sheet-fields.js';

export type LineupCandidateInput = {
  playerId: number;
  playerName: string;
  comfort?: number | null;
  bestScore?: number | null;
  avgScore?: number | null;
  avgAccuracy?: number | null;
  playCount: number;
};

export type GeneratedLineup = {
  beatmapId: number;
  starterPlayerIds: number[];
  starterPlayerNames: string[];
  substitutePlayerIds: number[];
  substitutePlayerNames: string[];
};

/** Sheet rows belong to users; imported scores carry the roster id in `player_id` as well. */
function isRowOf(row: Record<string, unknown>, user_id: number, beatmap_id: number): boolean {
  return Number(row.user_id ?? row.player_id) === user_id && Number(row.beatmap_id) === beatmap_id;
}

/** Numbers above zero: a play saved without a value holds 0 or null. */
function positiveValues(rows: Array<Record<string, unknown>>, key: string): number[] {
  return rows.map((row) => Number(row[key])).filter((value) => Number.isFinite(value) && value > 0);
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/** What the sheet knows about each roster player on one map. */
export function lineupCandidates(
  roster: Array<{ player_id: number; user_id: number; name: string }>,
  beatmap_id: number,
  comforts: unknown[],
  scores: unknown[],
): LineupCandidateInput[] {
  return roster.map((player) => {
    const plays = scores.map(asObject).filter((row) => isRowOf(row, player.user_id, beatmap_id));
    const comfort = Number(
      comforts.map(asObject).find((row) => isRowOf(row, player.user_id, beatmap_id))?.comfort ?? NaN,
    );
    const points = positiveValues(plays, 'score');
    return {
      playerId: player.player_id,
      playerName: player.name,
      comfort: Number.isFinite(comfort) ? comfort : null,
      bestScore: points.length ? Math.max(...points) : null,
      avgScore: average(points),
      avgAccuracy: average(positiveValues(plays, 'accuracy')),
      playCount: plays.length,
    };
  });
}

export function rankLineupCandidates(candidates: LineupCandidateInput[]): LineupCandidateInput[] {
  return [...candidates].sort((a, b) => lineupRank(b) - lineupRank(a));
}

function lineupRank(row: LineupCandidateInput): number {
  const comfort = row.comfort ?? 5;
  const best = row.bestScore ?? 0;
  const avg = row.avgScore ?? 0;
  const acc = row.avgAccuracy ?? 0;
  const hasPlays = row.playCount > 0;

  const comfortNorm = comfort / 10;
  const bestNorm = best > 0 ? Math.min(best / 1_000_000, 1) : 0;
  const avgNorm = avg > 0 ? Math.min(avg / 1_000_000, 1) : 0;
  // osu! gives 0-1; older sheets may hold percentages.
  const accNorm = acc > 1 ? Math.min(acc / 100, 1) : acc;

  let score = comfortNorm * 0.35 + bestNorm * 0.3 + avgNorm * 0.2 + accNorm * 0.15;
  if (!hasPlays) score *= 0.45;
  return score;
}

export function generateLineupForBeatmap(
  beatmapId: number,
  candidates: LineupCandidateInput[],
  rosterCap: number,
): GeneratedLineup {
  const ranked = rankLineupCandidates(candidates);
  const cap = Math.max(1, rosterCap);
  const starters = ranked.slice(0, cap);
  const subs = ranked.slice(cap);
  return {
    beatmapId,
    starterPlayerIds: starters.map((row) => row.playerId),
    starterPlayerNames: starters.map((row) => row.playerName),
    substitutePlayerIds: subs.map((row) => row.playerId),
    substitutePlayerNames: subs.map((row) => row.playerName),
  };
}
