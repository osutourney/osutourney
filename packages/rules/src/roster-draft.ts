/** Most players a team can hold: the roster size, never below the players on the field. */
export function rosterCap(edition: { teamSize: number; teamRoster: number }): number {
  return Math.max(1, edition.teamSize, edition.teamRoster);
}

/** What each team still takes of a tier, and how many players that tier has free. */
export type TierPool = { name: string; perTeam: number; free: number };

/** New teams that the free players can complete: the scarcest tier decides. */
export function completeTeams(tiers: readonly TierPool[]): number {
  const limits = tiers.filter((tier) => tier.perTeam > 0).map((tier) => Math.floor(tier.free / tier.perTeam));
  return limits.length ? Math.min(...limits) : 0;
}

/**
 * Snake draft: deals `count` picks over teams with the given open spots, reversing the
 * direction every round (1 2 3 · 3 2 1 · 1 2 3). Returns the team index of each pick,
 * and stops early when every team is full.
 */
export function snakeOrder(openSpots: readonly number[], count: number): number[] {
  const left = openSpots.map((spots) => Math.max(0, Math.floor(spots)));
  const picks: number[] = [];
  let forward = left.map((_, index) => index);
  while (picks.length < count && left.some((spots) => spots > 0)) {
    for (const index of forward) {
      if (left[index]! <= 0 || picks.length >= count) continue;
      left[index]! -= 1;
      picks.push(index);
    }
    forward = [...forward].reverse();
  }
  return picks;
}
