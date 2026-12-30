/**
 * `lobbies.settings`: written by competition, the Discord bot, product and bancho, read by more.
 * This is the one list of its keys. A value with the wrong shape is ignored, not an error:
 * rows written by older versions must keep loading.
 */
import { z } from 'zod';
import { asRecord } from './json.js';

/** Ids were written as numbers and, by some older paths, as numeric strings. */
const id = z.union([z.number(), z.string()]);
const field = <T extends z.ZodTypeAny>(schema: T) => schema.nullish().catch(undefined);
const record = z.record(z.unknown());

const shape = {
  bracket_node_id: field(id),
  playing_side: field(z.string()),
  home_team_id: field(id),
  away_team_id: field(id),
  red_team_id: field(id),
  blue_team_id: field(id),
  team_ids: field(z.array(id)),
  mappool_id: field(id),
  referee_id: field(id),
  referee_ids: field(z.array(id)),
  streamer_id: field(id),
  streamer_ids: field(z.array(id)),
  caster_id: field(id),
  caster_ids: field(z.array(id)),
  irc: field(z.unknown()),
  autorefereeEnabled: field(z.boolean()),
  autoref_snapshot: field(record),
  autoref_panic: field(z.object({ by: z.unknown(), at: z.string() }).partial()),
  autoref_counted_games: field(z.array(id)),
  last_autoref_score: field(z.unknown()),
  scoresLocked: field(z.boolean()),
  finished_at: field(z.string()),
  osuLobbyId: field(z.string()),
  osuLobbyUrl: field(z.string()),
  match_rules: field(record),
  modMultipliers: field(z.unknown()),
  skip_mod_multipliers: field(z.boolean()),
  standings: field(z.unknown()),
  seedingMethod: field(z.string()),
  draft_team_mode: field(z.boolean()),
  players_per_side: field(id),
  lineup_mode: field(z.string()),
  mp_url: field(z.string()),
  advancement: field(z.unknown()),
  qualifier_totals: field(z.unknown()),
  qualifier_maps: field(z.unknown()),
  // Read, mostly in older rows or by their aliases, with more than one accepted shape.
  playersPerSide: field(z.unknown()),
  playingSide: field(z.unknown()),
  mode: field(z.unknown()),
  lobby_mode: field(z.unknown()),
  match_index: field(z.unknown()),
  matchIndex: field(z.unknown()),
  bracket_id: field(z.unknown()),
  auto_generated: field(z.unknown()),
  auto_schedule: field(z.unknown()),
  source: field(z.unknown()),
  max_teams: field(z.unknown()),
  dualLobbyGroup: field(z.unknown()),
  paired_lobby_id: field(z.unknown()),
  participants: field(z.unknown()),
  mp: field(z.unknown()),
  timers: field(z.unknown()),
  scoreMode: field(z.unknown()),
  score_mode: field(z.unknown()),
  teamMode: field(z.unknown()),
  team_mode: field(z.unknown()),
  max_aborts_per_map: field(z.unknown()),
  maxAbortsPerMap: field(z.unknown()),
  timeouts_per_team: field(z.unknown()),
  timeoutsPerTeam: field(z.unknown()),
  qual_pool_runs: field(z.unknown()),
  qualPoolRuns: field(z.unknown()),
  broadcast: field(z.unknown()),
  tournament_name: field(z.unknown()),
  shortName: field(z.unknown()),
  short_name: field(z.unknown()),
  tournament_short: field(z.unknown()),
  tournamentShort: field(z.unknown()),
};

export const lobbySettingsSchema = z.object(shape).passthrough();

export type LobbySettings = z.infer<typeof lobbySettingsSchema>;

/** What a writer may set: only the keys listed here. */
export type LobbySettingsPatch = { [K in keyof typeof shape]?: z.infer<(typeof shape)[K]> };

export function readLobbySettings(value: unknown): LobbySettings {
  const parsed = lobbySettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/**
 * A list as stored, bad elements and all (the schema above drops the whole list for one):
 * for readers that pick the good elements themselves.
 */
export function lobbyList(
  value: unknown, key: 'team_ids' | 'referee_ids' | 'streamer_ids' | 'caster_ids' | 'autoref_counted_games',
): unknown[] | undefined {
  const list = asRecord(value)[key];
  return Array.isArray(list) ? list : undefined;
}
