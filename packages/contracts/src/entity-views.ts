import { z } from 'zod';

/**
 * The stored fields clients may rely on for tournaments, rosters and mappools, as they travel.
 * Endpoints may join more data; only the declared fields are promised.
 */
const id = z.number().int();
const stored = { createdAt: z.string(), updatedAt: z.string() };

export const tournamentViewSchema = z.object({
  id: id,
  main_guild_id: z.string().nullable(),
  ownerUserId: z.number().nullable(),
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
  portal: z.record(z.unknown()),
  ladderEnabled: z.boolean(),
  feedsIntoDivisionIds: z.array(z.unknown()),
  guildOverrides: z.record(z.unknown()),
  colors: z.record(z.unknown()),
  version: z.number().int(),
  ...stored,
});
export const eligibilityPolicyViewSchema = z.object({
  id: z.number().int(),
  edition_id: z.number().int(),
  division_id: z.number().int().nullable(),
  name: z.string(),
  rules: z.record(z.unknown()),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type EligibilityPolicyView = z.infer<typeof eligibilityPolicyViewSchema>;
export type EditionView = z.infer<typeof editionViewSchema>;

const brand = z.object({
  icon: z.string().nullable(),
  cover: z.string().nullable(),
  banner: z.string().nullable(),
  favicon: z.string().nullable(),
  color: z.string().nullable(),
});

/** An edition card: the stored edition plus its resolved branding and staff. */
export const editionListItemViewSchema = editionViewSchema.extend({
  brand,
  staff: z.array(z.object({ name: z.string(), avatar: z.string().nullable(), role: z.string() })),
  staff_count: z.number().int(),
});
export type EditionListItemView = z.infer<typeof editionListItemViewSchema>;

/** One edition with the tournament and phases it is shown with. */
export const editionDetailViewSchema = editionViewSchema.extend({
  brand,
  tournament: tournamentViewSchema,
  phases: z.array(z.record(z.unknown())),
});
export type EditionDetailView = z.infer<typeof editionDetailViewSchema>;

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
  eligibilityRules: z.record(z.unknown()),
  winnerTeamId: id.nullable(),
  winnerConfirmedAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  winnerSource: z.string().nullable(),
  winnerConfirmedBy: id.nullable(),
  ...stored,
});
export type DivisionView = z.infer<typeof divisionViewSchema>;

/** A division as the API lists it, with the settings it lifts to the top level. */
export const divisionListItemViewSchema = divisionViewSchema.extend({
  level: z.number().int(),
  isDefault: z.boolean(),
  sortOrder: z.number(),
  ladder: z.record(z.unknown()),
});
export type DivisionListItemView = z.infer<typeof divisionListItemViewSchema>;

/** How a team or player got its division. */
const divisionAssignment = {
  division_assigned_by: id.nullable(),
  division_assigned_at: z.string().nullable(),
  division_assignment_reason: z.string().nullable(),
  division_assignment_source: z.string().nullable(),
};

export const teamViewSchema = z.object({
  id: id,
  edition_id: id.nullable(),
  captain_id: id.nullable(),
  division_id: id.nullable(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  status: z.string(),
  source: z.string(),
  seed: z.number().int().nullable(),
  averageRank: z.number().int().nullable(),
  countries: z.array(z.unknown()),
  settings: z.record(z.unknown()),
  franchise_id: id,
  shortName: z.string().nullable(),
  editorPlayerIds: z.array(z.unknown()),
  ...divisionAssignment,
  ...stored,
});
export type TeamView = z.infer<typeof teamViewSchema>;

/** Lists leave out the short name; reading one team has it. */
export const teamListItemViewSchema = teamViewSchema.omit({ shortName: true }).extend({
  captainUsername: z.string().nullable(),
  captainAvatarUrl: z.string().nullable(),
  captainOsuId: z.string().nullable(),
});
export type TeamListItemView = z.infer<typeof teamListItemViewSchema>;

export const playerViewSchema = z.object({
  id: id,
  edition_id: id,
  user_id: id,
  team_id: id.nullable(),
  division_id: id.nullable(),
  status: z.string(),
  rank: z.number().int().nullable(),
  bws: z.number().int().nullable(),
  rating: z.number().nullable(),
  tier: z.string().nullable(),
  joinedAt: z.string().nullable(),
  country: z.string().nullable(),
  timezone: z.string().nullable(),
  isReserve: z.boolean(),
  badge: z.string().nullable(),
  profile: z.record(z.unknown()),
  ...divisionAssignment,
  ...stored,
});
export type PlayerView = z.infer<typeof playerViewSchema>;

/** A player with the account fields lists show. `username` is the platform name. */
export const playerListItemViewSchema = playerViewSchema.extend({
  username: z.string(),
  osuId: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
  osuUsername: z.string().nullable(),
  coverUrl: z.string().nullable(),
  pp: z.number().nullable(),
  team_name: z.string().nullable(),
  banner: z.string().nullable(),
});
export type PlayerListItemView = z.infer<typeof playerListItemViewSchema>;

export const staffMemberViewSchema = z.object({
  id: id,
  edition_id: id,
  user_id: id,
  roles: z.array(z.unknown()),
  permissions: z.array(z.unknown()),
  division_id: id.nullable(),
  active: z.boolean(),
  scopeType: z.string().nullable(),
  regionCodes: z.array(z.unknown()),
  hostGuildId: z.string().nullable(),
  ...stored,
});
export type StaffMemberView = z.infer<typeof staffMemberViewSchema>;

export const staffListItemViewSchema = staffMemberViewSchema.extend({
  username: z.string(),
  discordId: z.string().nullable(),
  osuId: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
  discordUsername: z.string().nullable(),
  discordAvatarUrl: z.string().nullable(),
  osuUsername: z.string().nullable(),
  osuAvatarUrl: z.string().nullable(),
});
export type StaffListItemView = z.infer<typeof staffListItemViewSchema>;

export const mappoolViewSchema = z.object({
  id: id,
  edition_id: id,
  round_id: id.nullable(),
  name: z.string(),
  status: z.string(),
  rules: z.record(z.unknown()),
  published: z.boolean(),
  links: z.unknown(),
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

/** Public roster rows carry less than the dashboard ones. */
export const publicPlayerViewSchema = playerViewSchema
  .pick({
    id: true, edition_id: true, user_id: true, team_id: true, division_id: true, status: true,
    rank: true, bws: true, rating: true, tier: true, isReserve: true, country: true,
    badge: true,
  })
  .extend({
    username: z.string(),
    osuId: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    countryCode: z.string().nullable(),
    team_name: z.string().nullable(),
  });
export type PublicPlayerView = z.infer<typeof publicPlayerViewSchema>;

export const publicStaffViewSchema = staffMemberViewSchema
  .pick({ id: true, edition_id: true, user_id: true, roles: true, active: true })
  .extend({ username: z.string(), avatarUrl: z.string().nullable(), countryCode: z.string().nullable() });
export type PublicStaffView = z.infer<typeof publicStaffViewSchema>;

export const poolerViewSchema = z.object({
  id: id,
  name: z.string(),
  avatarUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
});

const poolSummary = mappoolViewSchema.extend({
  gamemode: z.string(),
  coverUrl: z.string().nullable(),
  poolers: z.array(poolerViewSchema),
});

export const mappoolListItemViewSchema = poolSummary.extend({
  beatmapCount: z.number().int(),
  slotTallies: z.array(z.object({ prefix: z.string(), count: z.number().int() })),
  /** Average stars of its public reviews. */
  rating: z.object({ average: z.number().nullable(), count: z.number().int() }).optional(),
});
export type MappoolListItemView = z.infer<typeof mappoolListItemViewSchema>;

export const beatmapListItemViewSchema = beatmapViewSchema.extend({
  pooler_id: id.nullable(),
  unbannable: z.boolean(),
  unprotectable: z.boolean(),
  pooler: poolerViewSchema.nullable(),
  gamemode: z.string(),
});
export type BeatmapListItemView = z.infer<typeof beatmapListItemViewSchema>;

export const mappoolDetailViewSchema = poolSummary.extend({ beatmaps: z.array(beatmapListItemViewSchema) });
export type MappoolDetailView = z.infer<typeof mappoolDetailViewSchema>;
