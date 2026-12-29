import { z } from 'zod';

/**
 * What the competition endpoints answer, as it travels (timestamps are ISO strings). Clients read
 * these shapes: removing or retyping a field breaks installed desktop referees. Endpoints may send
 * more fields than declared here; only the declared ones are promised.
 */
const id = z.number().int();
const nullableId = id.nullable();
const timestamp = z.string();
const nullableTimestamp = timestamp.nullable();
const stored = { createdAt: timestamp, updatedAt: timestamp };

export const roundViewSchema = z.object({
  id,
  phase_id: nullableId,
  division_id: nullableId,
  index: z.number().int(),
  name: z.string(),
  startsAt: nullableTimestamp,
  endsAt: nullableTimestamp,
  settings: z.record(z.unknown()),
  ...stored,
});

export const lobbyViewSchema = z.object({
  id,
  edition_id: id,
  round_id: nullableId,
  division_id: nullableId,
  name: z.string(),
  externalId: z.string().nullable(),
  status: z.string(),
  scheduledAt: nullableTimestamp,
  startedAt: nullableTimestamp,
  endedAt: nullableTimestamp,
  settings: z.record(z.unknown()),
  ...stored,
});

export const matchViewSchema = z.object({
  id,
  edition_id: id,
  round_id: nullableId,
  division_id: nullableId,
  bracket_node_id: nullableId,
  lobby_id: nullableId,
  home_team_id: nullableId,
  away_team_id: nullableId,
  winner_team_id: nullableId,
  status: z.string(),
  bestOf: z.number().int().nullable(),
  scheduledAt: nullableTimestamp,
  startedAt: nullableTimestamp,
  endedAt: nullableTimestamp,
  result: z.record(z.unknown()),
  ...stored,
});

export const teamScoreViewSchema = z.object({
  match_id: id,
  team_id: id,
  score: z.number(),
  won: z.boolean(),
  details: z.record(z.unknown()),
  ...stored,
});

export const playerScoreViewSchema = z.object({
  id,
  match_score_id: id,
  player_id: id,
  score: z.number(),
  accuracy: z.number().nullable(),
  combo: z.number().nullable(),
  statistics: z.record(z.unknown()),
  ...stored,
});

export const refereeReleaseViewSchema = z.object({
  id,
  match_id: id,
  referee_id: nullableId,
  status: z.string(),
  payload: z.record(z.unknown()),
  releasedAt: nullableTimestamp,
  notes: z.string().nullable(),
  ...stored,
});

export const matchScoreViewSchema = z.object({
  id,
  match_id: id,
  beatmap_id: nullableId,
  index: z.number().int(),
  team_id: nullableId,
  score: z.number(),
  mods: z.array(z.unknown()),
  won: z.boolean(),
  details: z.record(z.unknown()),
  ...stored,
});

/** A match in a list, with the team names the server resolves for paged queries. */
export const matchListItemViewSchema = matchViewSchema.extend({
  home_team_name: z.string().nullable(),
  away_team_name: z.string().nullable(),
});

export const bracketViewSchema = z.object({
  id,
  phase_id: nullableId,
  division_id: nullableId,
  name: z.string(),
  type: z.string(),
  state: z.record(z.unknown()),
  ...stored,
});

export const bracketNodeViewSchema = z.object({
  id,
  bracket_id: id,
  round_id: nullableId,
  index: z.number().int(),
  next_node_id: nullableId,
  loser_next_node_id: nullableId,
  state: z.record(z.unknown()),
  ...stored,
});

export type MatchListItemView = z.infer<typeof matchListItemViewSchema>;
export type BracketView = z.infer<typeof bracketViewSchema>;
export type BracketNodeView = z.infer<typeof bracketNodeViewSchema>;
export type RoundView = z.infer<typeof roundViewSchema>;
export type LobbyView = z.infer<typeof lobbyViewSchema>;
export type MatchView = z.infer<typeof matchViewSchema>;
export type TeamScoreView = z.infer<typeof teamScoreViewSchema>;
export type MatchScoreView = z.infer<typeof matchScoreViewSchema>;
export type PlayerScoreView = z.infer<typeof playerScoreViewSchema>;
export type RefereeReleaseView = z.infer<typeof refereeReleaseViewSchema>;
