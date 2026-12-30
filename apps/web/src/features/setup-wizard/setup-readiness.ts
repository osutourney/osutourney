import { FORMAT_PRESET_IDS, type FormatPresetId } from '@osutourney/contracts/format-presets';
import { asRecord } from "@/lib/format-record"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

type Row = Record<string, unknown>

export type SetupStepId =
  | "preset"
  | "format"
  | "rules"
  | "schedule"
  | "eligibility"
  | "divisions"
  | "mappools"
  | "bindings"

export const SETUP_STEP_IDS: readonly SetupStepId[] = [
  "preset",
  "format",
  "rules",
  "schedule",
  "eligibility",
  "divisions",
  "mappools",
  "bindings",
] as const

export type SetupMissingReason =
  | "formatPreset"
  | "editionName"
  | "teamSizing"
  | "timezone"
  | "matchRules"
  | "registrationDates"
  | "registrationOrder"
  | "startsAt"
  | "noDivisions"
  | "noRounds"
  | "noMappools"
  | "noBeatmaps"
  | "unboundRounds"
  | "boundPoolEmpty"

export type SetupStepStatus = {
  id: SetupStepId
  complete: boolean
  missing: SetupMissingReason[]
}

export type EditionSetupReadiness = {
  steps: SetupStepStatus[]
  completedCount: number
  totalCount: number
  allComplete: boolean
  setupCompletedAt: string | null
  unboundRoundIds: string[]
}

export type EvaluateEditionSetupInput = {
  edition: Row | null | undefined
  tournament?: Row | null | undefined
  divisions: readonly Row[]
  rounds: readonly Row[]
  mappools: readonly Row[]
}

function validDateMs(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime()
  if (typeof value !== "string" || !value.trim()) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

function positiveNum(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) && n >= 1 ? n : null
}

/** Beatmap count from either `beatmapCount` summary or embedded `beatmaps` array. */
export function poolBeatmapCount(pool: Row): number {
  const count = Number(pool.beatmapCount)
  if (Number.isFinite(count) && count >= 0) return count
  return Array.isArray(pool.beatmaps) ? pool.beatmaps.length : 0
}

/** Resolve the mappool bound to a round (`settings.mappool_id`, else legacy `pool.round_id`). */
export function boundPoolIdForRound(
  round: Row,
  poolsByRoundId: ReadonlyMap<string, string>,
): string | null {
  const settings = asRecord(round.settings) ?? {}
  const raw = settings.mappool_id ?? settings.mappoolId
  if (raw != null && String(raw).trim() !== "") return String(raw)
  return poolsByRoundId.get(String(round.id)) ?? null
}

/** ISO timestamp stored on `editions.settings.setupCompletedAt`, or null if unfinished. */
export function getSetupCompletedAt(edition: Row | null | undefined): string | null {
  const value = readStoredEditionSettings(edition?.settings).setupCompletedAt
  return typeof value === "string" && value.trim() ? value : null
}

/** Kind of tournament picked in the wizard (`editions.settings.structure.formatPreset`). */
export function readFormatPreset(edition: Row | null | undefined): { id: FormatPresetId; teams: number | null } | null {
  const stored = asRecord(readStoredEditionSettings(edition?.settings).structure?.formatPreset)
  const id = FORMAT_PRESET_IDS.find((preset) => preset === stored?.id)
  return id ? { id, teams: positiveNum(stored?.teams) } : null
}

/** Auto-open only on unfinished `draft` editions for hosts with `manageAll`. */
export function shouldAutoOpenSetupWizard(input: {
  edition: Row | null | undefined
  canManage: boolean
}): boolean {
  if (!input.canManage || !input.edition) return false
  if (String(input.edition.status ?? "") !== "draft") return false
  return getSetupCompletedAt(input.edition) == null
}

/**
 * Single source of truth for wizard step completion and the "Finish setup" gate.
 * Every required check must pass before the host can mark the setup complete.
 */
export function evaluateEditionSetup(input: EvaluateEditionSetupInput): EditionSetupReadiness {
  const edition = input.edition ?? {}
  const editionSettings = readStoredEditionSettings(edition.settings)
  const tournamentSettings = readStoredTournamentSettings(input.tournament?.settings)
  const setupCompletedAt = getSetupCompletedAt(input.edition)

  // An edition that already has divisions chose its rounds without a preset.
  const presetMissing: SetupMissingReason[] =
    readFormatPreset(input.edition) || input.divisions.length > 0 ? [] : ["formatPreset"]

  // 1. Format & identity
  const formatMissing: SetupMissingReason[] = []
  const name = String(edition.name ?? "").trim()
  if (!name) formatMissing.push("editionName")
  const teamSize = positiveNum(edition.teamSize ?? edition.team_size)
  const teamRoster = positiveNum(edition.teamRoster ?? edition.team_roster)
  if (teamSize == null || teamRoster == null || teamRoster < teamSize) {
    formatMissing.push("teamSizing")
  }
  const timezone = String(
    editionSettings.timezone
      ?? tournamentSettings.timezone
      ?? "",
  ).trim()
  if (!timezone) formatMissing.push("timezone")

  // 2. Match rules
  const rulesMissing: SetupMissingReason[] = []
  const matchRules = asRecord(editionSettings.match_rules ?? editionSettings.matchRules)
  const draft = asRecord(matchRules?.draft)
  const timers = asRecord(matchRules?.timers)
  const hasRules = Boolean(
    matchRules
      && typeof matchRules.format === "string"
      && matchRules.format.trim()
      && draft
      && (positiveNum(draft.bestOf) != null || positiveNum(draft.firstTo) != null)
      && draft.bansPerTeam != null
      && draft.protectsPerTeam != null
      && timers
      && Object.keys(timers).length > 0,
  )
  if (!hasRules) rulesMissing.push("matchRules")

  // 3. Schedule & dates
  const scheduleMissing: SetupMissingReason[] = []
  const regOpen = validDateMs(edition.registrationOpensAt ?? edition.registration_opens_at)
  const regClose = validDateMs(edition.registrationClosesAt ?? edition.registration_closes_at)
  const startsAt = validDateMs(edition.startsAt ?? edition.starts_at)
  if (regOpen == null || regClose == null) {
    scheduleMissing.push("registrationDates")
  } else if (regOpen >= regClose) {
    scheduleMissing.push("registrationOrder")
  }
  if (startsAt == null) scheduleMissing.push("startsAt")

  // 4. Divisions & rounds
  const divisionsMissing: SetupMissingReason[] = []
  if (input.divisions.length === 0) divisionsMissing.push("noDivisions")
  if (input.rounds.length === 0) divisionsMissing.push("noRounds")

  // 5. Mappools & beatmaps
  const mappoolsMissing: SetupMissingReason[] = []
  const poolsById = new Map<string, Row>()
  const poolsByRoundId = new Map<string, string>()
  for (const pool of input.mappools) {
    const id = String(pool.id)
    poolsById.set(id, pool)
    const legacyRound = pool.round_id ?? pool.roundId
    if (legacyRound != null && !poolsByRoundId.has(String(legacyRound))) {
      poolsByRoundId.set(String(legacyRound), id)
    }
  }
  if (input.mappools.length === 0) {
    mappoolsMissing.push("noMappools")
  } else if (!input.mappools.some((pool) => poolBeatmapCount(pool) >= 1)) {
    mappoolsMissing.push("noBeatmaps")
  }

  // 6. Bind pools to all rounds
  const bindingsMissing: SetupMissingReason[] = []
  const unboundRoundIds: string[] = []
  let emptyBoundPool = false
  if (input.rounds.length === 0) {
    bindingsMissing.push("noRounds")
  } else {
    for (const round of input.rounds) {
      const boundId = boundPoolIdForRound(round, poolsByRoundId)
      const pool = boundId ? poolsById.get(boundId) : undefined
      if (!pool) {
        unboundRoundIds.push(String(round.id))
      } else if (poolBeatmapCount(pool) < 1) {
        emptyBoundPool = true
      }
    }
    if (unboundRoundIds.length > 0) bindingsMissing.push("unboundRounds")
    if (emptyBoundPool) bindingsMissing.push("boundPoolEmpty")
  }

  // Eligibility is always complete: open ranks (empty rules) are valid.
  const eligibilityMissing: SetupMissingReason[] = []

  const steps: SetupStepStatus[] = [
    { id: "preset", complete: presetMissing.length === 0, missing: presetMissing },
    { id: "format", complete: formatMissing.length === 0, missing: formatMissing },
    { id: "rules", complete: rulesMissing.length === 0, missing: rulesMissing },
    { id: "schedule", complete: scheduleMissing.length === 0, missing: scheduleMissing },
    { id: "eligibility", complete: true, missing: eligibilityMissing },
    { id: "divisions", complete: divisionsMissing.length === 0, missing: divisionsMissing },
    { id: "mappools", complete: mappoolsMissing.length === 0, missing: mappoolsMissing },
    { id: "bindings", complete: bindingsMissing.length === 0, missing: bindingsMissing },
  ]
  const completedCount = steps.filter((step) => step.complete).length
  return {
    steps,
    completedCount,
    totalCount: steps.length,
    allComplete: completedCount === steps.length,
    setupCompletedAt,
    unboundRoundIds,
  }
}
