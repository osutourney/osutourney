/**
 * Pure match-draft FSM shared by `@osutourney/competition` (API) and local referee mode.
 * No DB / Nest / infra deps.
 */
import type { DraftSide, RollChoice } from "./node-draft.js"
import { expandSideOrder, otherSide, type DraftPhaseOrder } from "./draft-phase-order.js"

export type { DraftPhaseOrder }

export type DraftMode = "manual" | "auto"
export type DraftStepType = "ban" | "protect" | "pick" | "play" | "tiebreaker"
export type DraftStepStatus = "pending" | "active" | "done" | "skipped"
export type FirstPickPolicy = "roll" | "red" | "blue"
export type LineupMode = "strict" | "flexible"

export type DraftRules = {
  bansPerTeam: number
  protectsPerTeam: number
  firstPick: FirstPickPolicy
  bestOf: number
  firstTo: number
  protectOrder?: DraftPhaseOrder
  banOrder?: DraftPhaseOrder
  doublePick?: boolean
  doubleBan?: boolean
  maxSameModPickStreak?: number
  maxSameModBanStreak?: number
  tiebreaker?: boolean
  playersPerSide?: number
  lineupMode?: LineupMode
}

export type DomainDraftStep = {
  index: number
  type: DraftStepType
  side?: DraftSide
  slot?: string
  beatmap_id?: number
  status: DraftStepStatus
}

export type DomainDraftEntry = {
  side: DraftSide
  slot?: string
  beatmap_id?: number
  at: string
}

export type DraftLocks = {
  unbannable: string[]
  unprotectable: string[]
  tiebreaker?: string
}

export type MatchDraft = {
  mode: DraftMode
  /** Numeric API id, or local mappool UUID string. */
  mappool_id?: number | string
  rules: DraftRules
  locks?: DraftLocks
  phases: DomainDraftStep[]
  currentStep: number
  roll?: { red: number; blue: number; winner: DraftSide }
  rollTies?: number
  choice?: RollChoice
  protects: DomainDraftEntry[]
  bans: DomainDraftEntry[]
  picks: DomainDraftEntry[]
  score: { red: number; blue: number }
  mpIds: string[]
  status: "idle" | "drafting" | "playing" | "finished"
}

export type DraftFirsts = { protectBan: DraftSide; pick: DraftSide; winner?: DraftSide }

export const defaultDraftRules = (partial?: Partial<DraftRules>): DraftRules => ({
  bansPerTeam: partial?.bansPerTeam ?? 2,
  protectsPerTeam: partial?.protectsPerTeam ?? 1,
  firstPick: partial?.firstPick ?? "roll",
  bestOf: partial?.bestOf ?? 5,
  firstTo: partial?.firstTo ?? 3,
  protectOrder: partial?.protectOrder,
  banOrder: partial?.banOrder,
  doublePick: partial?.doublePick,
  doubleBan: partial?.doubleBan,
  maxSameModPickStreak: partial?.maxSameModPickStreak,
  maxSameModBanStreak: partial?.maxSameModBanStreak,
  tiebreaker: partial?.tiebreaker,
  playersPerSide: partial?.playersPerSide,
  lineupMode: partial?.lineupMode,
})

function modFamily(slot: string): string {
  const trimmed = slot.trim()
  if (!trimmed) return ""
  return trimmed.replace(/[0-9]+$/i, "").toUpperCase() || trimmed.toUpperCase()
}

function wouldExceedSameModStreak(
  entries: DomainDraftEntry[],
  nextSlot: string | undefined,
  max: number | undefined,
): boolean {
  if (!nextSlot || max == null || max <= 0) return false
  const family = modFamily(nextSlot)
  if (!family) return false
  let streak = 0
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const slot = entries[i]?.slot
    if (!slot || modFamily(slot) !== family) break
    streak += 1
  }
  return streak + 1 > max
}

export function firstsForChoice(winner: DraftSide, choice?: RollChoice): DraftFirsts {
  const loser = otherSide(winner)
  if (choice === "first_pick") return { protectBan: loser, pick: winner, winner }
  if (choice === "second_pick") return { protectBan: winner, pick: loser, winner }
  if (choice === "first_protect_ban") return { protectBan: winner, pick: loser, winner }
  if (choice === "second_protect_ban") return { protectBan: loser, pick: winner, winner }
  return { protectBan: winner, pick: winner, winner }
}

export function totalMaps(rules: DraftRules): number {
  return Math.max(rules.bestOf, rules.firstTo * 2 - 1)
}

export function buildDraftPhases(
  rules: DraftRules,
  first: DraftSide | DraftFirsts = "red",
  locks?: DraftLocks,
): DomainDraftStep[] {
  const firsts: DraftFirsts =
    typeof first === "string"
      ? { protectBan: first, pick: first, winner: first }
      : first
  const phases: DomainDraftStep[] = []
  const push = (type: DraftStepType, side?: DraftSide, beatmap_id?: number) => {
    phases.push({
      index: phases.length,
      type,
      side,
      beatmap_id,
      status: phases.length === 0 ? "active" : "pending",
    })
  }

  const protectSides = expandSideOrder(
    rules.protectOrder ?? "abab",
    rules.protectsPerTeam,
    firsts.protectBan,
    firsts.winner,
  )
  for (const side of protectSides) push("protect", side)

  const banSides = expandSideOrder(
    rules.banOrder ?? "abab",
    rules.bansPerTeam,
    firsts.protectBan,
    firsts.winner,
  )
  for (const side of banSides) push("ban", side)

  const withTiebreaker = rules.tiebreaker !== false
  const picks = Math.max(0, totalMaps(rules) - (withTiebreaker ? 1 : 0))
  for (let i = 0; i < picks; i++) {
    push("pick", i % 2 === 0 ? firsts.pick : otherSide(firsts.pick))
    push("play")
  }
  if (withTiebreaker) {
    const tb = locks?.tiebreaker === undefined ? undefined : Number(locks.tiebreaker)
    push("tiebreaker", undefined, tb !== undefined && Number.isFinite(tb) ? tb : undefined)
  }
  return phases
}

export function createMatchDraft(input: {
  mode: DraftMode
  mappool_id?: number | string
  rules?: Partial<DraftRules>
  locks?: DraftLocks
}): MatchDraft {
  const rules = defaultDraftRules(input.rules)
  const firstSide: DraftSide = rules.firstPick === "blue" ? "blue" : "red"
  const phases =
    rules.firstPick === "roll" ? [] : buildDraftPhases(rules, firstSide, input.locks)
  return {
    mode: input.mode,
    mappool_id: input.mappool_id,
    rules,
    locks: input.locks,
    phases,
    currentStep: 0,
    protects: [],
    bans: [],
    picks: [],
    score: { red: 0, blue: 0 },
    mpIds: [],
    status: "drafting",
  }
}

const hasProgress = (draft: MatchDraft) => draft.phases.some((step) => step.status === "done")

export function applyRoll(draft: MatchDraft, red: number, blue: number): MatchDraft {
  if (hasProgress(draft)) throw new Error("Rolls cannot change once the draft has started")
  if (red === blue) return { ...draft, roll: undefined, rollTies: (draft.rollTies ?? 0) + 1 }
  const winner: DraftSide = red > blue ? "red" : "blue"
  return {
    ...draft,
    roll: { red, blue, winner },
    rollTies: undefined,
    choice: undefined,
    phases: buildDraftPhases(draft.rules, firstsForChoice(winner), draft.locks),
    currentStep: 0,
    status: "drafting",
  }
}

export function applyRollChoice(draft: MatchDraft, choice: RollChoice): MatchDraft {
  if (!draft.roll) throw new Error("Roll first: the winner of the roll makes the choice")
  if (hasProgress(draft)) throw new Error("The choice cannot change once the draft has started")
  return {
    ...draft,
    choice,
    phases: buildDraftPhases(draft.rules, firstsForChoice(draft.roll.winner, choice), draft.locks),
    currentStep: 0,
  }
}

export function setTiebreakerBeatmap(draft: MatchDraft, beatmap_id: number): MatchDraft {
  const locks: DraftLocks = {
    unbannable: draft.locks?.unbannable ?? [],
    unprotectable: draft.locks?.unprotectable ?? [],
    tiebreaker: String(beatmap_id),
  }
  return {
    ...draft,
    locks,
    phases: draft.phases.map((step) =>
      step.type === "tiebreaker" ? { ...step, beatmap_id } : step,
    ),
  }
}

function activeStep(draft: MatchDraft): DomainDraftStep | undefined {
  if (draft.status === "finished") return undefined
  return draft.phases.find((step) => step.status === "active") ?? draft.phases[draft.currentStep]
}

function advancePhases(phases: DomainDraftStep[], fromIndex: number): DomainDraftStep[] {
  return phases.map((step, i) => {
    if (i === fromIndex) return { ...step, status: "done" as const }
    if (step.status === "pending" && i === fromIndex + 1) return { ...step, status: "active" as const }
    return step
  })
}

type MapAction = {
  type: "protect" | "ban" | "pick"
  side: DraftSide
  beatmap_id: number
  slot?: string
}

function assertMapAllowed(draft: MatchDraft, action: MapAction) {
  const id = String(action.beatmap_id)
  const ids = (list: DomainDraftEntry[]) => list.map((row) => String(row.beatmap_id))
  const { locks, rules } = draft
  if (locks?.tiebreaker === id) throw new Error("The tiebreaker is not part of the draft")
  if (action.type === "protect") {
    if (locks?.unprotectable.includes(id)) throw new Error("This map cannot be protected")
    if ([...ids(draft.protects), ...ids(draft.bans), ...ids(draft.picks)].includes(id)) {
      throw new Error("Beatmap already used in draft")
    }
    return
  }
  if (action.type === "ban") {
    if (locks?.unbannable.includes(id)) throw new Error("This map cannot be banned")
    if (ids(draft.protects).includes(id)) throw new Error("A protected map cannot be banned")
    if (ids(draft.picks).includes(id)) throw new Error("Beatmap already used in draft")
    if (ids(draft.bans).includes(id) && !rules.doubleBan) throw new Error("Double ban is not allowed")
    if (wouldExceedSameModStreak(draft.bans, action.slot, rules.maxSameModBanStreak)) {
      throw new Error("Same-mod ban limit reached")
    }
    return
  }
  if (ids(draft.bans).includes(id)) throw new Error("A banned map cannot be picked")
  if (ids(draft.picks).includes(id) && !rules.doublePick) throw new Error("Double pick is not allowed")
  if (wouldExceedSameModStreak(draft.picks, action.slot, rules.maxSameModPickStreak)) {
    throw new Error("Same-mod pick limit reached")
  }
}

export function applyDraftAction(draft: MatchDraft, action: MapAction): MatchDraft {
  if (draft.status === "finished") throw new Error("Draft already finished")
  const step = activeStep(draft)
  if (!step || step.type !== action.type) {
    throw new Error(`Expected ${step?.type ?? "none"} step, got ${action.type}`)
  }
  if (step.side && step.side !== action.side) {
    throw new Error(`Expected side ${step.side}`)
  }
  assertMapAllowed(draft, action)
  const entry: DomainDraftEntry = {
    side: action.side,
    beatmap_id: action.beatmap_id,
    slot: action.slot,
    at: new Date().toISOString(),
  }
  const key = action.type === "protect" ? "protects" : action.type === "ban" ? "bans" : "picks"
  return {
    ...draft,
    [key]: [...draft[key], entry],
    phases: advancePhases(draft.phases, step.index),
    currentStep: step.index + 1,
  }
}

export function skipActiveDraftStep(draft: MatchDraft): MatchDraft {
  if (draft.status === "finished") throw new Error("Draft already finished")
  const step = activeStep(draft)
  if (!step || (step.type !== "protect" && step.type !== "ban" && step.type !== "pick")) {
    throw new Error("Only protect, ban, or pick steps can be skipped")
  }
  const phases = draft.phases.map((phase, i) => {
    if (i === step.index) return { ...phase, status: "skipped" as const }
    if (phase.status === "pending" && i === step.index + 1) {
      return { ...phase, status: "active" as const }
    }
    return phase
  })
  return {
    ...draft,
    phases,
    currentStep: step.index + 1,
  }
}

export function applyPlayResult(draft: MatchDraft, winner: DraftSide): MatchDraft {
  const step = activeStep(draft)
  if (!step || (step.type !== "play" && step.type !== "tiebreaker")) {
    throw new Error("Not in a play step")
  }
  const score = {
    red: draft.score.red + (winner === "red" ? 1 : 0),
    blue: draft.score.blue + (winner === "blue" ? 1 : 0),
  }
  const finished = score.red >= draft.rules.firstTo || score.blue >= draft.rules.firstTo
  // A decided series leaves no step waiting: nothing else is asked of either side.
  const phases = finished
    ? draft.phases.map((phase, i) => (i === step.index ? { ...phase, status: "done" as const } : phase))
    : advancePhases(draft.phases, step.index)
  return {
    ...draft,
    score,
    phases,
    currentStep: step.index + 1,
    status: finished ? "finished" : "playing",
  }
}

export function skipPlaySteps(draft: MatchDraft): MatchDraft {
  let next = draft
  for (;;) {
    const step = activeStep(next)
    if (!step || (step.type !== "play" && step.type !== "tiebreaker") || step.status !== "active") {
      break
    }
    next = {
      ...next,
      phases: advancePhases(next.phases, step.index),
      currentStep: step.index + 1,
    }
  }
  const drafted = next.phases.every((step) => step.status === "done" || step.status === "skipped")
  return drafted ? { ...next, status: "playing" } : next
}

export function undoLastDraftAction(draft: MatchDraft): MatchDraft {
  const lastDone = [...draft.phases]
    .reverse()
    .find((step) => step.status === "done" || step.status === "skipped")
  if (!lastDone) return draft
  const wasSkipped = lastDone.status === "skipped"
  const phases = draft.phases.map((step) => {
    if (step.index === lastDone.index) return { ...step, status: "active" as const }
    if (step.index > lastDone.index && step.status === "active") {
      return { ...step, status: "pending" as const }
    }
    return step
  })
  const strip = <T extends DomainDraftEntry>(list: T[]) => {
    if (wasSkipped) return list
    if (lastDone.type === "protect" || lastDone.type === "ban" || lastDone.type === "pick") {
      return list.slice(0, -1)
    }
    return list
  }
  return {
    ...draft,
    phases,
    currentStep: lastDone.index,
    protects: lastDone.type === "protect" ? strip(draft.protects) : draft.protects,
    bans: lastDone.type === "ban" ? strip(draft.bans) : draft.bans,
    picks: lastDone.type === "pick" ? strip(draft.picks) : draft.picks,
    status: "drafting",
  }
}

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function readDraftFromResult(result: unknown): MatchDraft | undefined {
  const draft = asObject(result).draft
  if (!draft || typeof draft !== "object") return undefined
  return draft as MatchDraft
}

export function writeDraftToResult(result: unknown, draft: MatchDraft): Record<string, unknown> {
  return { ...asObject(result), draft }
}
