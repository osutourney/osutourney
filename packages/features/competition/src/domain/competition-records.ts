/** What the competition rules read and write, independent of how it is stored. */

export type EditionRecord = {
  id: number;
  tournament_id: number;
  status: string;
  settings: unknown;
};

export type DivisionRecord = {
  id: number;
  edition_id: number;
  capacity: number | null;
  settings: unknown;
};

export type RoundRecord = {
  id: number;
  phase_id: number | null;
  division_id: number | null;
  index: number;
  name: string;
  startsAt: Date | null;
  endsAt: Date | null;
  settings: unknown;
};

export type BracketRecord = {
  id: number;
  phase_id: number | null;
  division_id: number | null;
  name: string;
  type: string;
  state: unknown;
};

export type BracketNodeRecord = {
  id: number;
  bracket_id: number;
  round_id: number | null;
  index: number;
  next_node_id: number | null;
  loser_next_node_id: number | null;
  state: unknown;
};

export type LobbyRecord = {
  id: number;
  edition_id: number;
  round_id: number | null;
  name: string;
  status: string;
  scheduledAt: Date | null;
  createdAt: Date;
  settings: unknown;
};

export type MatchRecord = {
  id: number;
  round_id: number | null;
  bracket_node_id: number | null;
  lobby_id: number | null;
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
  status: string;
  scheduledAt: Date | null;
  result: unknown;
};

export type TeamRecord = {
  id: number;
  name: string;
  seed: number | null;
  division_id: number | null;
};

export type RosterPlayerRecord = {
  id: number;
  user_id: number;
  team_id: number | null;
  isReserve: boolean;
};

export type OsuPlayerRecord = {
  player_id: number;
  team_id: number | null;
  osu_id: string | null;
};

export type AvailabilityRecord = {
  user_id: number;
  startsAt: Date;
  endsAt: Date;
};

export type LobbyScoreRecord = {
  lobby_id: number | null;
  index: number;
  team_id: number | null;
  score: number;
  details: unknown;
};

export type MatchScoreRecord = {
  match_id: number;
  team_id: number | null;
  won: boolean;
  details: unknown;
};
