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
  const accNorm = acc > 0 ? Math.min(acc / 100, 1) : 0;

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
