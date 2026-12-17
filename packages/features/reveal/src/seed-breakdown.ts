/** Nest-shaped SeedBreakdown vista snapshot (pure). */

export type SeedBreakdownPoolMap = { beatmapId: number; slot: string; label: string };
export type SeedBreakdownPlayer = {
  id: number;
  name: string;
  avatar?: string | null;
  mapsPlayed: number;
  mapsTotal: number;
  individualSeed: number | null;
};
export type SeedBreakdownCell = {
  playerId: number;
  beatmapId: number;
  score: number;
  seed: number;
};
export type SeedBreakdownTeamMap = { beatmapId: number; score: number; seed: number };
export type SeedBreakdownSnapshot = {
  team: {
    id: number;
    name: string;
    icon?: string | null;
    seed: number | null;
    countries: string[];
  };
  pool: SeedBreakdownPoolMap[];
  players: SeedBreakdownPlayer[];
  cells: SeedBreakdownCell[];
  teamMaps: SeedBreakdownTeamMap[];
  avgTeamSeed: number | null;
};

export type SeedBreakdownScore = {
  playerId: number;
  beatmapId: number;
  score: number;
};

export function buildSeedBreakdownPool(
  maps: Array<{ id: number; slot: string; index: number }>,
): SeedBreakdownPoolMap[] {
  return [...maps]
    .sort((a, b) => a.slot.localeCompare(b.slot, undefined, { numeric: true }) || a.index - b.index)
    .map((map) => ({ beatmapId: map.id, slot: map.slot, label: map.slot }));
}

/** Rank scores descending within each beatmap → seed 1..n. */
export function seedRanksByBeatmap(scores: SeedBreakdownScore[]): Map<string, number> {
  const byMap = new Map<number, SeedBreakdownScore[]>();
  for (const row of scores) {
    const list = byMap.get(row.beatmapId) ?? [];
    list.push(row);
    byMap.set(row.beatmapId, list);
  }
  const ranks = new Map<string, number>();
  for (const [beatmapId, list] of byMap) {
    const sorted = [...list].sort((a, b) => b.score - a.score);
    sorted.forEach((row, index) => {
      ranks.set(`${row.playerId}:${beatmapId}`, index + 1);
    });
  }
  return ranks;
}

export function buildSeedBreakdownSnapshot(input: {
  team: { id: number; name: string; icon?: string | null; seed?: number | null; countries?: string[] };
  players: Array<{ id: number; name: string; avatar?: string | null; rank?: number | null }>;
  maps: Array<{ id: number; slot: string; index: number }>;
  scores: SeedBreakdownScore[];
}): SeedBreakdownSnapshot {
  const pool = buildSeedBreakdownPool(input.maps);
  const ranks = seedRanksByBeatmap(input.scores);
  const mapsTotal = pool.length;
  const players: SeedBreakdownPlayer[] = input.players.map((player) => {
    const played = pool.filter((map) =>
      input.scores.some((score) => score.playerId === player.id && score.beatmapId === map.beatmapId)).length;
    return {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      mapsPlayed: played,
      mapsTotal,
      individualSeed: player.rank ?? null,
    };
  });
  const cells: SeedBreakdownCell[] = [];
  for (const player of players) {
    for (const map of pool) {
      const hit = input.scores.find((score) => score.playerId === player.id && score.beatmapId === map.beatmapId);
      if (!hit) continue;
      cells.push({
        playerId: player.id,
        beatmapId: map.beatmapId,
        score: hit.score,
        seed: ranks.get(`${player.id}:${map.beatmapId}`) ?? mapsTotal,
      });
    }
  }
  const teamMaps: SeedBreakdownTeamMap[] = pool.map((map) => {
    const mapScores = input.scores.filter((score) => score.beatmapId === map.beatmapId);
    const score = mapScores.reduce((sum, row) => sum + row.score, 0);
    const seed = mapScores.length === 0
      ? mapsTotal
      : Math.min(...mapScores.map((row) => ranks.get(`${row.playerId}:${map.beatmapId}`) ?? mapsTotal));
    return { beatmapId: map.beatmapId, score, seed };
  });
  const seeds = players.map((player) => player.individualSeed).filter((value): value is number => typeof value === 'number');
  const avgTeamSeed = seeds.length === 0
    ? null
    : Number((seeds.reduce((sum, value) => sum + value, 0) / seeds.length).toFixed(2));
  return {
    team: {
      id: input.team.id,
      name: input.team.name,
      icon: input.team.icon,
      seed: input.team.seed ?? null,
      countries: input.team.countries ?? [],
    },
    pool,
    players,
    cells,
    teamMaps,
    avgTeamSeed,
  };
}
