import type { SecondBan } from '@osutourney/contracts/competition';
import { draftScore, recordedScore, type DraftScore, type DraftSide, type RollChoice } from './node-draft.js';
import { expandSideOrder, otherSide, type DraftPhaseOrder } from './draft-phase-order.js';

export type { DraftPhaseOrder };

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
  secondBan?: SecondBan
}

export type DomainDraftStep = {
  index: number
  type: DraftStepType
  side?: DraftSide
  slot?: string
  beatmap_id?: number
  status: DraftStepStatus
  /** Ban of the second ban phase; its side may wait for a map result. */
  secondBan?: true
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
  /** Set when staff correct the score by hand: added to what the map winners give. */
  scoreAdjust?: DraftScore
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
  secondBan: partial?.secondBan,
})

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

const alternate = (starter: DraftSide | undefined, turn: number): DraftSide | undefined => {
  if (!starter) return undefined
  return turn % 2 === 0 ? starter : otherSide(starter)
}

/** Who starts the second ban phase, when the rules settle it before any map is played. */
function secondBanStarter(rules: DraftRules, firsts: DraftFirsts): DraftSide | undefined {
  const first = rules.secondBan?.first
  const winner = firsts.winner ?? firsts.protectBan
  if (first === "roll_winner") return winner
  if (first === "roll_loser") return otherSide(winner)
  if (first !== "same" && first !== "reverse") return undefined
  const opener = expandSideOrder(rules.banOrder ?? "abab", 1, firsts.protectBan, firsts.winner)[0]!
  return first === "same" ? opener : otherSide(opener)
}

/**
 * Settles the sides of a second ban phase that follows a map result, again after every result,
 * correction or undo. Once one of its bans is made, the order stays.
 */
function withSecondBanSides(draft: MatchDraft): MatchDraft {
  const first = draft.rules.secondBan?.first
  if (first !== "last_map_winner" && first !== "last_map_loser") return draft
  const bans = draft.phases.filter((step) => step.secondBan)
  if (bans.length === 0 || bans.some((step) => step.status === "done")) return draft
  const winner = draft.phases.filter((step) => step.type === "play" && step.index < bans[0]!.index).at(-1)?.side
  const starter = winner && first === "last_map_loser" ? otherSide(winner) : winner
  return {
    ...draft,
    phases: draft.phases.map((step) =>
      step.secondBan ? { ...step, side: alternate(starter, step.index - bans[0]!.index) } : step,
    ),
  }
}

/** Everything that follows from the map winners, after any change to them. */
const settled = (draft: MatchDraft): MatchDraft => withSecondBanSides({ ...draft, score: draftScore(draft) })

/** A score typed by staff stands, and the maps recorded from then on add to it. */
export function overrideDraftScore(draft: MatchDraft, score: DraftScore): MatchDraft {
  const won = recordedScore(draft.phases)
  return { ...draft, score, scoreAdjust: { red: score.red - won.red, blue: score.blue - won.blue } }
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
  const push = (type: DraftStepType, side?: DraftSide, extra?: Partial<DomainDraftStep>) => {
    phases.push({
      index: phases.length,
      type,
      side,
      status: phases.length === 0 ? "active" : "pending",
      ...extra,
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
  const secondStarter = secondBanStarter(rules, firsts)
  for (let i = 0; i < picks; i++) {
    push("pick", i % 2 === 0 ? firsts.pick : otherSide(firsts.pick))
    push("play")
    // Nothing left to pick afterwards: the phase would ban for no one.
    const second = rules.secondBan
    if (!second || i + 1 !== second.afterPicks || i + 1 >= picks) continue
    for (let ban = 0; ban < second.bansPerTeam * 2; ban++) {
      push("ban", alternate(secondStarter, ban), { secondBan: true })
    }
  }
  if (withTiebreaker) {
    const tb = locks?.tiebreaker === undefined ? undefined : Number(locks.tiebreaker)
    push("tiebreaker", undefined, { beatmap_id: tb !== undefined && Number.isFinite(tb) ? tb : undefined })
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

const BLOCK_MESSAGES = {
  tiebreaker: "The tiebreaker is not part of the draft",
  unprotectable: "This map cannot be protected",
  unbannable: "This map cannot be banned",
  protected: "A protected map cannot be banned",
  used: "Beatmap already used in draft",
  doubleBan: "Double ban is not allowed",
  banStreak: "Same-mod ban limit reached",
  banned: "A banned map cannot be picked",
  doublePick: "Double pick is not allowed",
  pickStreak: "Same-mod pick limit reached",
} as const

export type DraftBlockReason = keyof typeof BLOCK_MESSAGES

type DraftListType = MapAction["type"]

const LIST_KEYS = { protect: "protects", ban: "bans", pick: "picks" } as const

function modFamily(slot: string | undefined): string {
  const trimmed = (slot ?? "").trim()
  return trimmed.replace(/[0-9]+$/i, "").toUpperCase() || trimmed.toUpperCase()
}

/** Whether the run of one mod family around `at` is longer than `max`. */
function exceedsStreak(entries: Array<{ slot?: string }>, at: number, max: number | undefined): boolean {
  const family = modFamily(entries[at]?.slot)
  if (!family || max == null || max <= 0) return false
  const same = (i: number) => i >= 0 && i < entries.length && modFamily(entries[i]!.slot) === family
  let from = at
  let to = at
  while (same(from - 1)) from -= 1
  while (same(to + 1)) to += 1
  return to - from + 1 > max
}

/**
 * Why a map cannot take a place of the draft: a new entry, or (`at`) the one being corrected. A
 * protect comes before every pick, so a correction of it is not blocked by what was picked later.
 */
export function draftMapBlock(
  draft: {
    protects: Array<{ beatmap_id?: number; slot?: string }>
    bans: Array<{ beatmap_id?: number; slot?: string }>
    picks: Array<{ beatmap_id?: number; slot?: string }>
    locks?: DraftLocks
    rules: Partial<DraftRules> | { doubleBan?: boolean; doublePick?: boolean; maxSameModBanStreak?: number; maxSameModPickStreak?: number }
  },
  action: { type: DraftListType; beatmap_id: number | string; slot?: string },
  at?: number,
): DraftBlockReason | undefined {
  const id = String(action.beatmap_id)
  const { locks, rules } = draft
  const edited = (type: DraftListType) => at !== undefined && action.type === type
  const has = (type: DraftListType) =>
    draft[LIST_KEYS[type]].some((row, i) => String(row.beatmap_id) === id && !(edited(type) && i === at))
  const streak = (max: number | undefined) => {
    const list: Array<{ slot?: string }> = [...draft[LIST_KEYS[action.type]]]
    const index = at ?? list.length
    list[index] = { slot: action.slot }
    return exceedsStreak(list, index, max)
  }
  if (locks?.tiebreaker === id) return "tiebreaker"
  if (action.type === "protect") {
    if (locks?.unprotectable.includes(id)) return "unprotectable"
    const picked = at === undefined && has("pick")
    return has("protect") || has("ban") || picked ? "used" : undefined
  }
  if (action.type === "ban") {
    if (locks?.unbannable.includes(id)) return "unbannable"
    if (has("protect")) return "protected"
    if (has("pick")) return "used"
    if (has("ban") && !rules.doubleBan) return "doubleBan"
    return streak(rules.maxSameModBanStreak) ? "banStreak" : undefined
  }
  if (has("ban")) return "banned"
  if (has("pick") && !rules.doublePick) return "doublePick"
  return streak(rules.maxSameModPickStreak) ? "pickStreak" : undefined
}

function assertMapAllowed(draft: MatchDraft, action: MapAction, at?: number) {
  const reason = draftMapBlock(draft, action, at)
  if (reason) throw new Error(BLOCK_MESSAGES[reason])
}

export type DraftEdit = {
  type: DraftListType
  /** Position in the protects, bans or picks. */
  index: number
  beatmap_id?: number
  slot?: string
  winner?: DraftSide
}

function editMap(draft: MatchDraft, edit: DraftEdit & { beatmap_id: number }): MatchDraft {
  const key = LIST_KEYS[edit.type]
  const entry = draft[key][edit.index]
  if (!entry) throw new Error("There is no such draft entry")
  assertMapAllowed(draft, { ...edit, side: entry.side }, edit.index)
  const next = { ...entry, beatmap_id: edit.beatmap_id, slot: edit.slot }
  return { ...draft, [key]: draft[key].map((row, i) => (i === edit.index ? next : row)) }
}

/** Puts right who won the map of a pick, and everything that follows from the score. */
function editWinner(draft: MatchDraft, pickIndex: number, winner: DraftSide): MatchDraft {
  const play = draft.phases.filter((step) => step.type === "play")[pickIndex]
  if (play?.status !== "done") throw new Error("This map has not been played")
  if (play.side === winner) return draft
  const score = { ...draft.score }
  if (play.side) {
    score[play.side] = Math.max(0, score[play.side] - 1)
    score[winner] += 1
  }
  const phases = draft.phases.map((step) => (step.index === play.index ? { ...step, side: winner } : step))
  const next = settled({ ...draft, score, phases })
  const { firstTo } = next.rules
  const finished = next.score.red >= firstTo || next.score.blue >= firstTo
  if (finished) {
    const closed = next.phases.map((step) =>
      step.status === "active" ? { ...step, status: "pending" as const } : step,
    )
    return { ...next, phases: closed, status: "finished" }
  }
  if (draft.status !== "finished") return next
  const resume = next.phases.find((step) => step.status === "pending")?.index
  const reopened = next.phases.map((step) =>
    step.index === resume ? { ...step, status: "active" as const } : step,
  )
  return { ...next, phases: reopened, status: "playing" }
}

/** Corrects a done entry without undoing what came after it. */
export function applyDraftEdit(draft: MatchDraft, edit: DraftEdit): MatchDraft {
  const { beatmap_id } = edit
  const mapped = beatmap_id === undefined ? draft : editMap(draft, { ...edit, beatmap_id })
  if (edit.winner === undefined) return mapped
  if (edit.type !== "pick") throw new Error("Only a played pick has a winner")
  return editWinner(mapped, edit.index, edit.winner)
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
  // No map result to go by: whoever bans first in the second phase sets the order.
  const ordered = step.secondBan && !step.side
    ? draft.phases.map((phase) =>
        phase.secondBan && phase.index >= step.index
          ? { ...phase, side: alternate(action.side, phase.index - step.index) }
          : phase,
      )
    : draft.phases
  const entry: DomainDraftEntry = {
    side: action.side,
    beatmap_id: action.beatmap_id,
    slot: action.slot,
    at: new Date().toISOString(),
  }
  const key = LIST_KEYS[action.type]
  return {
    ...draft,
    [key]: [...draft[key], entry],
    phases: advancePhases(ordered, step.index),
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
  // The winner stays on the step: the score is read back from it.
  const done = draft.phases.map((phase, i) =>
    i === step.index ? { ...phase, side: winner, status: "done" as const } : phase,
  )
  const counted = { ...draft.score, [winner]: draft.score[winner] + 1 }
  const score = draftScore({ phases: done, score: counted, scoreAdjust: draft.scoreAdjust })
  const finished = score.red >= draft.rules.firstTo || score.blue >= draft.rules.firstTo
  // A decided series leaves no step waiting: nothing else is asked of either side.
  const phases = finished
    ? done
    : done.map((phase, i) =>
        i === step.index + 1 && phase.status === "pending" ? { ...phase, status: "active" as const } : phase,
      )
  return withSecondBanSides({
    ...draft,
    score,
    phases,
    currentStep: step.index + 1,
    status: finished ? "finished" : "playing",
  })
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
  const isPlay = lastDone.type === "play" || lastDone.type === "tiebreaker"
  const result = isPlay ? lastDone.side : undefined
  const score = { ...draft.score }
  if (result) score[result] = Math.max(0, score[result] - 1)
  const phases = draft.phases.map((step) => {
    if (step.index === lastDone.index) {
      return { ...step, side: isPlay ? undefined : step.side, status: "active" as const }
    }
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
  return settled({
    ...draft,
    score,
    phases,
    currentStep: lastDone.index,
    protects: lastDone.type === "protect" ? strip(draft.protects) : draft.protects,
    bans: lastDone.type === "ban" ? strip(draft.bans) : draft.bans,
    picks: lastDone.type === "pick" ? strip(draft.picks) : draft.picks,
    status: "drafting",
  })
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
