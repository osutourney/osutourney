import { secondBanSchema } from "@osutourney/contracts/competition"
import { z } from "zod"

const uuid = z.string().uuid()
const isoDate = z.string().min(1)

const localMatchFormatSchema = z.enum(["team_match", "qualifier", "play_all"])
export type LocalMatchFormat = z.infer<typeof localMatchFormatSchema>

const localDraftRulesSchema = z.object({
  bansPerTeam: z.number().int().nonnegative().default(2),
  protectsPerTeam: z.number().int().nonnegative().default(1),
  bestOf: z.number().int().positive().default(5),
  firstTo: z.number().int().positive().default(3),
  firstPick: z.enum(["roll", "red", "blue"]).default("roll"),
  protectOrder: z.enum(["abba", "abab", "winner_first", "loser_first", "fixed"]).optional(),
  banOrder: z.enum(["abba", "abab", "winner_first", "loser_first", "fixed"]).optional(),
  doublePick: z.boolean().optional(),
  doubleBan: z.boolean().optional(),
  maxSameModPickStreak: z.number().int().positive().optional(),
  maxSameModBanStreak: z.number().int().positive().optional(),
  tiebreaker: z.boolean().optional(),
  playersPerSide: z.number().int().positive().optional(),
  secondBan: secondBanSchema.optional(),
})

export type LocalDraftRules = z.infer<typeof localDraftRulesSchema>

const DEFAULT_DRAFT_RULES: LocalDraftRules = {
  bansPerTeam: 2,
  protectsPerTeam: 1,
  bestOf: 5,
  firstTo: 3,
  firstPick: "roll",
}

const localMatchRulesSchema = z.object({
  format: localMatchFormatSchema.default("team_match"),
  draft: localDraftRulesSchema.default(DEFAULT_DRAFT_RULES),
  teamSize: z.number().int().positive().optional(),
})

export type LocalMatchRules = z.infer<typeof localMatchRulesSchema>

const DEFAULT_MATCH_RULES: LocalMatchRules = {
  format: "team_match",
  draft: DEFAULT_DRAFT_RULES,
}

const localTournamentSchema = z.object({
  id: uuid,
  name: z.string().min(1).max(200),
  abbreviation: z.string().max(32).optional(),
  createdAt: isoDate,
  updatedAt: isoDate,
})

const localEditionSchema = z.object({
  id: uuid,
  tournamentId: uuid,
  name: z.string().min(1).max(200),
  matchRules: localMatchRulesSchema.default(DEFAULT_MATCH_RULES),
  createdAt: isoDate,
  updatedAt: isoDate,
})

const localPlayerSchema = z.object({
  id: uuid,
  teamId: uuid.nullable().default(null),
  /** Display / Bancho nick when osuUsername is omitted. */
  username: z.string().min(1).max(100),
  osuId: z.string().max(32).nullish().transform((v) => v ?? null),
  osuUsername: z.string().max(100).nullish().transform((v) => v ?? null),
  /** Snowflake for Discord `<@id>` mentions in referee pastes. */
  discordId: z.string().max(32).nullish().transform((v) => v ?? null),
  discordUsername: z.string().max(100).nullish().transform((v) => v ?? null),
  isReserve: z.boolean().nullish().transform((v) => v ?? undefined),
})

const localTeamSchema = z.object({
  id: uuid,
  name: z.string().min(1).max(100),
  captainId: uuid.nullish().transform((v) => v ?? null),
  logoUrl: z.string().nullish().transform((v) => v ?? null),
  seed: z.number().int().nullish().transform((v) => v ?? null),
})

/** osu! lookup / JSON often sends `null`; treat as omitted. */
const optionalString = z.string().nullish().transform((v) => v ?? undefined)
const optionalNumber = z.number().nullish().transform((v) => v ?? undefined)
const optionalId = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v == null ? undefined : v))

const localBeatmapSchema = z.object({
  id: uuid,
  osuBeatmapId: optionalId,
  beatmapSetId: optionalId,
  slot: z.string().min(1).max(16),
  mod: optionalString,
  title: optionalString,
  artist: optionalString,
  version: optionalString,
  mapper: optionalString,
  sr: optionalNumber,
  bpm: optionalNumber,
  length: optionalNumber,
  cs: optionalNumber,
  ar: optionalNumber,
  od: optionalNumber,
  hp: optionalNumber,
  maxCombo: optionalNumber,
  coverUrl: optionalString,
  songUrl: optionalString,
  unbannable: z.boolean().nullish().transform((v) => v ?? undefined),
  unprotectable: z.boolean().nullish().transform((v) => v ?? undefined),
  tiebreaker: z.boolean().nullish().transform((v) => v ?? undefined),
})

const localMappoolSchema = z.object({
  id: uuid,
  name: z.string().min(1).max(100),
  beatmaps: z.array(localBeatmapSchema).default([]),
})

const localMatchStatusSchema = z.enum(["open", "closed", "forfeit"])

const localLobbySchema = z.object({
  id: uuid,
  matchId: uuid,
  name: z.string().min(1).max(200),
  status: z.enum(["open", "closed", "forfeit"]).default("open"),
  externalId: z.string().nullable().optional(),
  redTeamId: uuid.nullable().optional(),
  blueTeamId: uuid.nullable().optional(),
  /** Qualifier / play_all team ids attached to the lobby. */
  teamIds: z.array(uuid).default([]),
  mappoolId: uuid.nullable().optional(),
  settings: z.record(z.unknown()).default({}),
  draft: z.unknown().optional(),
  refereeUserId: z.union([z.string(), z.number()]).nullable().optional(),
  closedAt: isoDate.nullable().optional(),
})

const localMatchSchema = z.object({
  id: uuid,
  name: z.string().min(1).max(200),
  format: localMatchFormatSchema.default("team_match"),
  status: localMatchStatusSchema.default("open"),
  homeTeamId: uuid.nullable().optional(),
  awayTeamId: uuid.nullable().optional(),
  mappoolId: uuid.nullable().optional(),
  rules: localMatchRulesSchema.optional(),
  result: z.record(z.unknown()).optional(),
  createdAt: isoDate,
  updatedAt: isoDate,
  closedAt: isoDate.nullable().optional(),
})

/** Full portable edition document (export / import unit). */
export const localEditionBundleSchema = z.object({
  kind: z.literal("osutourney.referee.local"),
  version: z.literal(1),
  tournament: localTournamentSchema,
  edition: localEditionSchema,
  teams: z.array(localTeamSchema).default([]),
  players: z.array(localPlayerSchema).default([]),
  mappools: z.array(localMappoolSchema).default([]),
  matches: z.array(localMatchSchema).default([]),
  lobbies: z.array(localLobbySchema).default([]),
})

type LocalTournament = z.infer<typeof localTournamentSchema>
type LocalEdition = z.infer<typeof localEditionSchema>
export type LocalPlayer = z.infer<typeof localPlayerSchema>
export type LocalTeam = z.infer<typeof localTeamSchema>
export type LocalBeatmap = z.infer<typeof localBeatmapSchema>
export type LocalMappool = z.infer<typeof localMappoolSchema>
export type LocalMatch = z.infer<typeof localMatchSchema>
export type LocalLobby = z.infer<typeof localLobbySchema>
export type LocalEditionBundle = z.infer<typeof localEditionBundleSchema>
export const localStoreDocumentSchema = z.object({
  version: z.literal(1),
  editions: z.record(localEditionBundleSchema),
})

export type LocalStoreDocument = z.infer<typeof localStoreDocumentSchema>

export function newLocalId(): string {
  return crypto.randomUUID()
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function createEmptyBundle(input: {
  tournamentName: string
  editionName: string
  abbreviation?: string
}): LocalEditionBundle {
  const now = nowIso()
  const tournamentId = newLocalId()
  const editionId = newLocalId()
  return {
    kind: "osutourney.referee.local",
    version: 1,
    tournament: {
      id: tournamentId,
      name: input.tournamentName.trim(),
      abbreviation: input.abbreviation?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    },
    edition: {
      id: editionId,
      tournamentId,
      name: input.editionName.trim(),
      matchRules: DEFAULT_MATCH_RULES,
      createdAt: now,
      updatedAt: now,
    },
    teams: [],
    players: [],
    mappools: [],
    matches: [],
    lobbies: [],
  }
}
