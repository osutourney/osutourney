export type StandingInput = {
  team_id: number;
  points?: number;
  createdAt?: Date;
};

export type Standing = StandingInput & {
  wins: number;
  position: number;
};

export function computeStandingsFromScores(
  placements: readonly StandingInput[],
  matchWins: ReadonlyMap<number, number> | Record<number, number>,
): Standing[] {
  const winsFor = (teamId: number) => typeof (matchWins as ReadonlyMap<number, number>).get === 'function'
    ? ((matchWins as ReadonlyMap<number, number>).get(teamId) ?? 0)
    : ((matchWins as Record<number, number>)[teamId] ?? 0);

  return placements
    .map((placement) => ({ ...placement, wins: winsFor(placement.team_id) }))
    .sort((left, right) => (
      right.wins - left.wins
      || (right.points ?? 0) - (left.points ?? 0)
      || (left.createdAt?.getTime() ?? 0) - (right.createdAt?.getTime() ?? 0)
    ))
    .map((standing, index) => ({ ...standing, position: index + 1 }));
}
