/**
 * Qualifier ranking: seeding score DESC, then average score DESC, then seed ASC.
 * Host-only — autoreferee does not compute standings.
 */

export type QualifierStandingEntry = {
  osuId: string;
  playerId?: number;
  teamId?: number;
  /** Ranking / seeding score used for order (higher is better). */
  score: number;
  /** Average map score for wiki-style tiebreak (optional). */
  averageScore?: number;
  seed: number;
};

export type RankedStanding = QualifierStandingEntry & {
  rank: number;
  advances: boolean;
};

export function rankQualifierStandings(
  entries: QualifierStandingEntry[],
  opts?: { topN?: number },
): RankedStanding[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const avgA = a.averageScore ?? a.score;
    const avgB = b.averageScore ?? b.score;
    if (avgB !== avgA) return avgB - avgA;
    // Without a registration seed the order of the rows must not decide who advances.
    return a.seed - b.seed || (a.teamId ?? 0) - (b.teamId ?? 0);
  });
  const topN = opts?.topN;
  return sorted.map((row, index) => ({
    ...row,
    rank: index + 1,
    advances: topN == null ? false : index < topN,
  }));
}
