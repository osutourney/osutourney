/** The seeds of an edition as the exports hand them out: team, map and player scores. */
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

export type MapTotals = {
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

export type SeedBreakdownRound = {
  /** `null` when the edition has no qualifier results and the seeds are the ones staff set. */
  round_id: number | null;
  round_name: string | null;
  division_id: number | null;
  division_name: string | null;
  seeding_method: string | null;
  /** Version of the published formulas the seeds were computed with. */
  formula_version: number | null;
  /** `false` while the seeds can still change. */
  final: boolean;
  maps: SeedMapInfo[];
  teams: SeedBreakdownTeam[];
};

export type EditionSeedBreakdown = { edition_id: number; rounds: SeedBreakdownRound[] };
