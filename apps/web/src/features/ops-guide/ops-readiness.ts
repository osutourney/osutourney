import { asRecord } from "@/lib/format-record"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"

type Row = Record<string, unknown>

export type OpsStepId =
  | "screen"
  | "announce"
  | "startTournament"
  | "toAssignment"
  | "assign"
  | "finalize"
  | "startDivisions"
  | "qualLobbies"
  | "qualAdvance"
  | "runBracket"

export const OPS_STEP_IDS: readonly OpsStepId[] = [
  "screen",
  "announce",
  "startTournament",
  "toAssignment",
  "assign",
  "finalize",
  "startDivisions",
  "qualLobbies",
  "qualAdvance",
  "runBracket",
] as const

export type OpsStepHref =
  | "screenings"
  | "settings"
  | "divisions"
  | "matches"
  | "rounds"
  | "bracket"

/** What the primary button should do for the current step. */
export type OpsPrimaryAction =
  | "open"
  | "beginCompetition"
  | "none"

export type OpsStepStatus = {
  id: OpsStepId
  applicable: boolean
  complete: boolean
  optional: boolean
  href: OpsStepHref
  primaryAction: OpsPrimaryAction
}

export type EditionOpsReadiness = {
  steps: OpsStepStatus[]
  /** Applicable steps only. */
  applicableSteps: OpsStepStatus[]
  currentStep: OpsStepStatus | null
  completedCount: number
  totalCount: number
  allComplete: boolean
  editionStatus: string
  hasQualifiers: boolean
  singleDivision: boolean
  /** Accepted entries still without a division (includes fake Auto teams). */
  unassignedCount: number
  orphanUnassignedCount: number
  defaultDivisionId: string | null
  defaultDivisionName: string | null
  qualifierRoundId: string | null
}

export type EvaluateEditionOpsInput = {
  edition: Row | null | undefined
  screenings?: readonly Row[]
  divisions?: readonly Row[]
  rounds?: readonly Row[]
  lobbies?: readonly Row[]
  /** Accepted players/teams still without a division. */
  unassignedCount?: number
  /** Subset of unassigned that look like generated/demo leftovers. */
  orphanUnassignedCount?: number
}

const POST_SETUP_STATUSES = new Set(["screening", "assignment", "active"])

function statusOf(edition: Row | null | undefined): string {
  return String(edition?.status ?? "").toLowerCase()
}

function settingsOf(edition: Row | null | undefined) {
  return readStoredEditionSettings(edition?.settings)
}

function screeningsModuleOn(edition: Row | null | undefined): boolean {
  const settings = settingsOf(edition)
  const snap = asRecord(settings.modulesSnapshot)
  if (snap && typeof snap.screenings === "boolean") return snap.screenings
  const modules = asRecord(settings.modules)
  if (modules && typeof modules.screenings === "boolean") return modules.screenings
  return true
}

function isQualifierRound(round: Row): boolean {
  const settings = asRecord(round.settings) ?? {}
  const type = String(settings.type ?? "").toLowerCase()
  const code = String(settings.code ?? "").toLowerCase()
  if (settings.enabled === false) return false
  if (type === "qualifiers" || code === "qualifiers") return true
  return String(round.name ?? "").toLowerCase().includes("qual")
}

function isQualifierLobby(lobby: Row, qualRoundIds: ReadonlySet<string>): boolean {
  const settings = readLobbySettings(lobby.settings)
  if (settings.kind === "qualifier" || settings.type === "qualifier") return true
  const roundId = lobby.round_id ?? lobby.roundId
  return roundId != null && qualRoundIds.has(String(roundId))
}

/** Seeds of the whole round are settled and fill the bracket. */
function qualifierIsFinal(round: Row): boolean {
  return asRecord(asRecord(round.settings)?.qualifier)?.final === true
}

function divisionStarted(division: Row): boolean {
  const status = String(division.status ?? "").toLowerCase()
  return status === "running" || status === "completed"
}

function isDefaultDivision(division: Row): boolean {
  const settings = asRecord(division.settings) ?? {}
  return settings.isDefault === true
}

/** Demo / generator leftovers that often lack a division. */
export function isOrphanPoolEntry(row: Row): boolean {
  const source = String(row.source ?? "").toLowerCase()
  if (source === "auto" || source === "generated" || source === "seed" || source === "fake") return true
  const name = String(row.name ?? "")
  return /^auto\s*[a-z]?\d+/i.test(name.trim())
}

/** True while hosts still need post-registration guidance for this edition. */
export function shouldShowOpsGuide(input: {
  edition: Row | null | undefined
  canManage: boolean
}): boolean {
  if (!input.canManage || !input.edition) return false
  return POST_SETUP_STATUSES.has(statusOf(input.edition))
}

/**
 * Auto-open once when the edition is in screening (after registration closed)
 * so hosts are not left staring at an empty Screenings page.
 */
export function shouldAutoOpenOpsGuide(input: {
  edition: Row | null | undefined
  canManage: boolean
}): boolean {
  return shouldShowOpsGuide(input) && statusOf(input.edition) === "screening"
}

/** Evaluate post-registration ops checklist for an edition. */
export function evaluateEditionOps(input: EvaluateEditionOpsInput): EditionOpsReadiness {
  const editionStatus = statusOf(input.edition)
  const settings = settingsOf(input.edition)
  const screeningsOn = screeningsModuleOn(input.edition)
  const screenings = input.screenings ?? []
  const divisions = input.divisions ?? []
  const rounds = input.rounds ?? []
  const lobbies = input.lobbies ?? []
  const unassignedCount = Math.max(0, Number(input.unassignedCount ?? 0) || 0)
  const orphanUnassignedCount = Math.max(0, Number(input.orphanUnassignedCount ?? 0) || 0)

  const pendingScreenings = screenings.filter((row) => {
    const status = String(row.status ?? "").toLowerCase()
    return status === "pending" || status === "queued" || status === ""
  }).length
  const announcedAt = settings.screening_results_sent_at ?? settings.screeningResultsSentAt
  const announced = typeof announcedAt === "string" && announcedAt.trim().length > 0

  const qualRounds = rounds.filter(isQualifierRound)
  const hasQualifiers = qualRounds.length > 0
  const qualifierRoundId = qualRounds[0] ? String(qualRounds[0].id) : null
  const qualRoundIds = new Set(qualRounds.map((round) => String(round.id)))
  const qualLobbies = lobbies.filter((lobby) => isQualifierLobby(lobby, qualRoundIds))
  const hasQualLobbies = qualLobbies.length > 0
  const hasQualAdvancement = hasQualifiers && qualRounds.every(qualifierIsFinal)
  const allDivisionsStarted =
    divisions.length > 0 && divisions.every(divisionStarted)
  const singleDivision = divisions.length === 1
  const defaultDivision = divisions.find(isDefaultDivision) ?? (singleDivision ? divisions[0] : undefined)

  const pastScreening = editionStatus !== "screening" && editionStatus !== "registration" && editionStatus !== "draft"
  const isActiveOrBeyond = editionStatus === "active" || editionStatus === "completed"
  const isAssignmentOrBeyond = editionStatus === "assignment" || isActiveOrBeyond
  const readyForLaunch = pendingScreenings === 0 && (screenings.length > 0 || pastScreening)

  const steps: OpsStepStatus[] = [
    {
      id: "screen",
      applicable: screeningsOn && POST_SETUP_STATUSES.has(editionStatus),
      complete: readyForLaunch,
      optional: false,
      href: "screenings",
      primaryAction: "open",
    },
    {
      id: "announce",
      applicable: screeningsOn && POST_SETUP_STATUSES.has(editionStatus) && !isActiveOrBeyond,
      complete: announced || pastScreening,
      optional: true,
      href: "screenings",
      primaryAction: "open",
    },
    // Single division: one “Start the tournament” instead of assignment jargon.
    {
      id: "startTournament",
      applicable: singleDivision && POST_SETUP_STATUSES.has(editionStatus) && !isActiveOrBeyond,
      complete: isActiveOrBeyond && allDivisionsStarted,
      optional: false,
      href: "divisions",
      primaryAction: "beginCompetition",
    },
    {
      id: "toAssignment",
      applicable: !singleDivision && POST_SETUP_STATUSES.has(editionStatus),
      complete: isAssignmentOrBeyond,
      optional: false,
      href: "settings",
      primaryAction: "open",
    },
    {
      id: "assign",
      applicable: !singleDivision && isAssignmentOrBeyond,
      complete: unassignedCount === 0 && (divisions.length > 0 || isActiveOrBeyond),
      optional: false,
      href: "divisions",
      primaryAction: "open",
    },
    {
      id: "finalize",
      applicable: !singleDivision && isAssignmentOrBeyond,
      complete: isActiveOrBeyond,
      optional: false,
      href: "divisions",
      primaryAction: "beginCompetition",
    },
    {
      id: "startDivisions",
      // Covers multi-division hosts and the rare single-division case where
      // the edition is active but a division was never started.
      applicable: isActiveOrBeyond && !allDivisionsStarted,
      complete: allDivisionsStarted,
      optional: false,
      href: "divisions",
      primaryAction: "open",
    },
    {
      id: "qualLobbies",
      applicable: isActiveOrBeyond && hasQualifiers,
      complete: hasQualLobbies,
      optional: false,
      href: "matches",
      // Opens Matches with ?generateQuals=1 so the host picks days + spacing.
      primaryAction: "open",
    },
    {
      id: "qualAdvance",
      applicable: isActiveOrBeyond && hasQualifiers,
      complete: hasQualAdvancement,
      optional: false,
      // The round page shows the seeds and the button that closes the round.
      href: "rounds",
      primaryAction: "open",
    },
    {
      id: "runBracket",
      applicable: isActiveOrBeyond,
      complete: allDivisionsStarted && (!hasQualifiers || hasQualAdvancement),
      optional: false,
      href: "bracket",
      primaryAction: "open",
    },
  ]

  const applicableSteps = steps.filter((step) => step.applicable)
  const completedCount = applicableSteps.filter((step) => step.complete).length
  const totalCount = applicableSteps.length
  const currentStep = applicableSteps.find((step) => !step.complete) ?? null

  return {
    steps,
    applicableSteps,
    currentStep,
    completedCount,
    totalCount,
    allComplete: totalCount > 0 && completedCount === totalCount,
    editionStatus,
    hasQualifiers,
    singleDivision,
    unassignedCount,
    orphanUnassignedCount,
    defaultDivisionId: defaultDivision ? String(defaultDivision.id) : null,
    defaultDivisionName: defaultDivision ? String(defaultDivision.name ?? "Main") : null,
    qualifierRoundId,
  }
}

/** Build a dashboard path for an ops step under an edition base URL. */
export function opsStepPath(
  editionBase: string,
  href: OpsStepHref,
  stepId?: OpsStepId,
  roundId?: string | number | null,
): string {
  switch (href) {
    case "screenings":
      return `${editionBase}/screenings`
    case "settings":
      return `${editionBase}/settings`
    case "divisions":
      return `${editionBase}/divisions`
    case "matches":
      return stepId === "qualLobbies"
        ? `${editionBase}/matches?generateQuals=1`
        : `${editionBase}/matches`
    case "rounds":
      return `${editionBase}/rounds${roundId != null ? `/${roundId}` : ""}`
    case "bracket":
      return `${editionBase}/bracket`
  }
}
