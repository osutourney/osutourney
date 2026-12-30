/**
 * Round / stage MVP ranking from individual map scores.
 * Order: avg score desc → accuracy desc → maps played desc → player_id asc.
 */

export type MvpPlay = {
  player_id: number;
  team_id: number | null;
  score: number;
  accuracy: number | null;
  /** When false the map does not count (e.g. post-series informative). */
  countsForMatch?: boolean;
};

export type MvpStanding = {
  player_id: number;
  team_id: number | null;
  avgScore: number;
  accuracy: number | null;
  mapsPlayed: number;
  rank: number;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Top N players for a single round from raw play rows. */
export function rankRoundMvp(plays: MvpPlay[], topN = 3): MvpStanding[] {
  const byPlayer = new Map<number, MvpPlay[]>();
  for (const play of plays) {
    if (play.countsForMatch === false) continue;
    if (!Number.isFinite(play.player_id) || !Number.isFinite(play.score)) continue;
    byPlayer.set(play.player_id, [...(byPlayer.get(play.player_id) ?? []), play]);
  }

  const standings: Omit<MvpStanding, 'rank'>[] = [];
  for (const [player_id, rows] of byPlayer) {
    if (rows.length === 0) continue;
    const avgScore = rows.reduce((sum, row) => sum + row.score, 0) / rows.length;
    const accuracies = rows.flatMap((row) => (row.accuracy == null ? [] : [row.accuracy]));
    const accuracy = accuracies.length === 0
      ? null
      : accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length;
    const team_id = rows.find((row) => row.team_id != null)?.team_id ?? null;
    standings.push({
      player_id,
      team_id,
      avgScore: round2(avgScore),
      accuracy: accuracy == null ? null : round2(accuracy),
      mapsPlayed: rows.length,
    });
  }

  standings.sort((a, b) => {
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    const accA = a.accuracy ?? -1;
    const accB = b.accuracy ?? -1;
    if (accB !== accA) return accB - accA;
    if (b.mapsPlayed !== a.mapsPlayed) return b.mapsPlayed - a.mapsPlayed;
    return a.player_id - b.player_id;
  });

  return standings.slice(0, Math.max(0, topN)).map((row, index) => ({
    ...row,
    rank: index + 1,
  }));
}
