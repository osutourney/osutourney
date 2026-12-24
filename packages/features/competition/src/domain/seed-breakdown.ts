import { qualifierMapScores, type QualifierRun, type QualifierScoringMode, type QualifierStanding } from './qualifier-round.js';

/** One player on one map run, `player` being the osu! id. */
export type QualifierPlayerRun = { player: string; map: string; score: number };

export type SeedMapInfo = {
  /** osu! beatmap id, or whatever the lobby log named the map with. */
  key: string;
  osu_beatmap_id: number | null;
  slot: string;
  title: string | null;
  artist: string | null;
  difficulty: string | null;
};

/** `seed` is the place on that map among everyone who played it; equal scores share it. */
export type SeedMapScore = { slot: string; osu_beatmap_id: number | null; score: number; seed: number };

export type SeedPlayerInfo = {
  player_id: number;
  osu_id: string | null;
  username: string | null;
  avatar_url: string | null;
  country: string | null;
  rank: number | null;
};

export type SeedTeamInfo = {
  team_id: number;
  name: string;
  logo_url: string | null;
  countries: string[];
  seed: number | null;
  players: SeedPlayerInfo[];
};

type MapTotals = {
  maps_played: number;
  total_score: number;
  average_score: number | null;
  average_map_seed: number | null;
  maps: SeedMapScore[];
};

export type SeedBreakdownPlayer = SeedPlayerInfo & MapTotals & {
  /** Place by average score among the players of the round. */
  seed: number | null;
};

export type SeedBreakdownTeam = Omit<SeedTeamInfo, 'team_id' | 'players'> & MapTotals & {
  team_id: number | null;
  advances: boolean;
  /** Value of the seeding method of the round: a sum, a percentage, Zipf points… */
  seeding_score: number | null;
  players: SeedBreakdownPlayer[];
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const mean = (values: readonly number[]) => values.length === 0
  ? null
  : round2(values.reduce((sum, value) => sum + value, 0) / values.length);

function place(score: number, all: readonly number[]): number {
  return 1 + all.filter((other) => other > score).length;
}

function mapTotals(
  own: ReadonlyMap<string, number> | undefined,
  field: ReadonlyMap<string, ReadonlyMap<string, number>>,
  maps: readonly SeedMapInfo[],
): MapTotals {
  const rows = maps.flatMap((map): SeedMapScore[] => {
    const score = own?.get(map.key);
    if (score === undefined) return [];
    const rivals = [...field.values()].flatMap((scores) => scores.get(map.key) ?? []);
    return [{ slot: map.slot, osu_beatmap_id: map.osu_beatmap_id, score, seed: place(score, rivals) }];
  });
  return {
    maps_played: rows.length,
    total_score: rows.reduce((sum, row) => sum + row.score, 0),
    average_score: mean(rows.map((row) => row.score)),
    average_map_seed: mean(rows.map((row) => row.seed)),
    maps: rows,
  };
}

/**
 * How every team got its seed: its place and score on each map, and those of its players.
 * The seeds are the ones of the round standings, never computed apart.
 */
export function buildSeedBreakdown(input: {
  standings: readonly QualifierStanding[];
  teamRuns: readonly QualifierRun[];
  playerRuns: readonly QualifierPlayerRun[];
  scoringMode?: QualifierScoringMode;
  maps: readonly SeedMapInfo[];
  teams: readonly SeedTeamInfo[];
  /** Players without a team, for individual rounds. */
  freePlayers?: readonly SeedPlayerInfo[];
}): SeedBreakdownTeam[] {
  const mode = input.scoringMode;
  const ranked = new Set(input.standings.map((row) => row.teamId != null ? `team:${row.teamId}` : `osu:${row.osuId}`));
  const byEntity = qualifierMapScores(input.teamRuns.filter((run) => ranked.has(run.entity)), mode);
  const teamById = new Map(input.teams.map((team) => [team.team_id, team]));
  // Players of teams without a seed do not push anyone down either.
  const seeded = new Set(input.standings.flatMap((row) => row.teamId != null
    ? (teamById.get(row.teamId)?.players ?? []).map((player) => player.osu_id)
    : [row.osuId]));
  const byPlayer = qualifierMapScores(
    input.playerRuns.filter((run) => seeded.has(run.player))
      .map((run) => ({ entity: run.player, map: run.map, score: run.score })), mode,
  );
  const freeByOsuId = new Map((input.freePlayers ?? []).map((player) => [player.osu_id, player]));

  const averages = [...byPlayer.values()].flatMap((scores) => mean([...scores.values()]) ?? []);
  const withScores = (player: SeedPlayerInfo): SeedBreakdownPlayer => {
    const totals = mapTotals(player.osu_id ? byPlayer.get(player.osu_id) : undefined, byPlayer, input.maps);
    return {
      ...player,
      seed: totals.average_score == null ? null : place(totals.average_score, averages),
      ...totals,
    };
  };

  return [...input.standings].sort((a, b) => a.rank - b.rank).map((row): SeedBreakdownTeam => {
    const team = row.teamId != null ? teamById.get(row.teamId) : undefined;
    const alone = row.osuId ? freeByOsuId.get(row.osuId) : undefined;
    const players = team?.players ?? (alone ? [alone] : []);
    return {
      team_id: row.teamId ?? null,
      name: team?.name ?? alone?.username ?? row.osuId ?? '',
      logo_url: team?.logo_url ?? alone?.avatar_url ?? null,
      countries: team?.countries ?? (alone?.country ? [alone.country] : []),
      seed: row.rank,
      advances: row.advances === true,
      seeding_score: row.score,
      ...mapTotals(byEntity.get(row.teamId != null ? `team:${row.teamId}` : `osu:${row.osuId}`), byEntity, input.maps),
      players: players.map(withScores),
    };
  });
}

/** Teams of an edition without qualifier results: only the seed staff gave them. */
export function seedListWithoutScores(teams: readonly SeedTeamInfo[]): SeedBreakdownTeam[] {
  const empty = { maps_played: 0, total_score: 0, average_score: null, average_map_seed: null, maps: [] };
  return [...teams]
    .sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity) || a.name.localeCompare(b.name))
    .map((team) => ({
      ...team, ...empty, advances: false, seeding_score: null,
      players: team.players.map((player) => ({ ...player, ...empty, seed: null })),
    }));
}
