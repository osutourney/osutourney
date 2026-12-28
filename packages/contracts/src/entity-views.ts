import { z } from 'zod';

/**
 * The stored fields clients may rely on for tournaments, rosters and mappools, as they travel.
 * Endpoints may join more data; only the declared fields are promised.
 */
const id = z.number().int();
const stored = { createdAt: z.string(), updatedAt: z.string() };

export const tournamentViewSchema = z.object({
  id: id,
  guild_id: z.string(),
  name: z.string(),
  shortName: z.string(),
  description: z.string().nullable(),
  logoUrl: z.string().nullable(),
  rules: z.record(z.unknown()),
  settings: z.record(z.unknown()),
  active: z.boolean(),
  ...stored,
});
export type TournamentView = z.infer<typeof tournamentViewSchema>;

export const editionViewSchema = z.object({
  id: id,
  tournament_id: id,
  index: z.number().int(),
  name: z.string(),
  shortName: z.string().nullable(),
  status: z.string(),
  gamemode: z.string(),
  winCondition: z.string(),
  teamSize: z.number().int(),
  teamRoster: z.number().int(),
  teamRosterMin: z.number().int().nullable(),
  teamFormationMode: z.string(),
  minRank: z.number().int().nullable(),
  maxRank: z.number().int().nullable(),
  countries: z.array(z.unknown()),
  registrationOpensAt: z.string().nullable(),
  registrationClosesAt: z.string().nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  settings: z.record(z.unknown()),
  ...stored,
});
export type EditionView = z.infer<typeof editionViewSchema>;

export const divisionViewSchema = z.object({
  id: id,
  edition_id: id,
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  color: z.string().nullable(),
  settings: z.record(z.unknown()),
  capacity: z.number().int().nullable(),
  status: z.string(),
  active: z.boolean(),
  ...stored,
});
export type DivisionView = z.infer<typeof divisionViewSchema>;

export const teamViewSchema = z.object({
  id: id,
  edition_id: id.nullable(),
  captain_id: id.nullable(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  status: z.string(),
  source: z.string(),
  seed: z.number().int().nullable(),
  averageRank: z.number().int().nullable(),
  countries: z.array(z.unknown()),
  settings: z.record(z.unknown()),
  ...stored,
});
export type TeamView = z.infer<typeof teamViewSchema>;

export const playerViewSchema = z.object({
  id: id,
  edition_id: id,
  user_id: id,
  team_id: id.nullable(),
  status: z.string(),
  rank: z.number().int().nullable(),
  country: z.string().nullable(),
  timezone: z.string().nullable(),
  isReserve: z.boolean(),
  ...stored,
});
export type PlayerView = z.infer<typeof playerViewSchema>;

export const staffMemberViewSchema = z.object({
  id: id,
  edition_id: id,
  user_id: id,
  roles: z.array(z.unknown()),
  permissions: z.array(z.unknown()),
  division_id: id.nullable(),
  active: z.boolean(),
  ...stored,
});
export type StaffMemberView = z.infer<typeof staffMemberViewSchema>;

export const mappoolViewSchema = z.object({
  id: id,
  edition_id: id,
  round_id: id.nullable(),
  name: z.string(),
  status: z.string(),
  rules: z.record(z.unknown()),
  published: z.boolean(),
  ...stored,
});
export type MappoolView = z.infer<typeof mappoolViewSchema>;

export const beatmapViewSchema = z.object({
  id: id,
  mappool_id: id,
  osuBeatmapId: z.number().int(),
  slot: z.string(),
  index: z.number().int(),
  title: z.string().nullable(),
  artist: z.string().nullable(),
  difficulty: z.string().nullable(),
  mapper: z.string().nullable(),
  mods: z.array(z.unknown()),
  starRating: z.number().nullable(),
  starRatingMods: z.number().nullable(),
  metadata: z.record(z.unknown()),
  ...stored,
});
export type BeatmapView = z.infer<typeof beatmapViewSchema>;
