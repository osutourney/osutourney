/**
 * `lobbies.settings`: written by competition, the Discord bot, product and bancho, read by more.
 * This is the one list of its keys. A value with the wrong shape is ignored, not an error:
 * rows written by older versions must keep loading.
 */
import { z } from 'zod';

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
  players_per_side: field(z.number()),
  lineup_mode: field(z.string()),
  mp_url: field(z.string()),
  advancement: field(z.unknown()),
  qualifier_totals: field(z.unknown()),
  qualifier_maps: field(z.unknown()),
};

export const lobbySettingsSchema = z.object(shape).passthrough();

export type LobbySettings = z.infer<typeof lobbySettingsSchema>;

/** What a writer may set: only the keys listed here. */
export type LobbySettingsPatch = { [K in keyof typeof shape]?: z.infer<(typeof shape)[K]> };

export function readLobbySettings(value: unknown): LobbySettings {
  const parsed = lobbySettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}
