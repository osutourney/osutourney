/**
 * Referee-sheet rule extras shared by the edition defaults and a round: warmups,
 * protect/ban order, roll outcome, same-mod streak limits, lineup / late-ban /
 * forfeit timers (edited in minutes, stored in seconds) and `rules.mp`.
 *
 * Every select has a concrete value (no "default" option): the defaults below mirror what the
 * autoreferee uses when nothing is stored.
 */

import { secondBanSchema, type SecondBanFirst } from "@osutourney/contracts/competition"

export const ROLL_OUTCOMES = [
  "winner_chooses",
  "winner_first_pick",
  "winner_first_ban",
  "winner_first_protect_ban",
  "higher_seed_chooses",
] as const

export type RollOutcome = (typeof ROLL_OUTCOMES)[number]

export const DEFAULT_ROLL_OUTCOME: RollOutcome = "winner_chooses"

/**
 * Outcomes offered in the UI for the current ban/protect counts.
 * Empty → no choice (Autoreferee auto-assigns first pick).
 */
export function rollOutcomesForDraft(bansPerTeam: number, protectsPerTeam: number): RollOutcome[] {
  const bans = Number.isFinite(bansPerTeam) ? Math.max(0, Math.floor(bansPerTeam)) : 0
  const protects = Number.isFinite(protectsPerTeam) ? Math.max(0, Math.floor(protectsPerTeam)) : 0
  if (protects <= 0 && bans <= 0) return []
  if (protects > 0) return ["winner_chooses", "winner_first_pick", "winner_first_protect_ban", "higher_seed_chooses"]
  return ["winner_chooses", "winner_first_pick", "winner_first_ban", "higher_seed_chooses"]
}

/** Keep a stored outcome if still valid; otherwise fall back to winner_chooses / first allowed. */
export function coerceRollOutcome(
  value: RollOutcome | string | undefined,
  allowed: readonly RollOutcome[],
): RollOutcome {
  if (allowed.length === 0) return DEFAULT_ROLL_OUTCOME
  if (value && (allowed as readonly string[]).includes(value)) return value as RollOutcome
  if (allowed.includes(DEFAULT_ROLL_OUTCOME)) return DEFAULT_ROLL_OUTCOME
  return allowed[0]!
}

/** i18n suffix for winner_chooses labels (`_bans` / `_protects`). */
export function rollChoosesContext(
  bansPerTeam: number,
  protectsPerTeam: number,
): "bans" | "protects" | null {
  const bans = Number.isFinite(bansPerTeam) ? Math.max(0, Math.floor(bansPerTeam)) : 0
  const protects = Number.isFinite(protectsPerTeam) ? Math.max(0, Math.floor(protectsPerTeam)) : 0
  if (protects > 0) return "protects"
  if (bans > 0) return "bans"
  return null
}

export type RuleExtras = {
  /** Teams may vote for and pick warmups before the match. */
  warmups: boolean
  protectOrder: string
  banOrder: string
  /** Same map may be picked by both teams (sheet-style double pick). */
  doublePick: boolean
  /** Same map may be banned by both teams (sheet-style double ban). */
  doubleBan: boolean
  /** Teams send their protects in private; they are shown together. */
  blindProtects: boolean
  /** Tier whose players can be banned from a map (empty = no tier ban). */
  tierBan: string
  tierBansPerTeam: string
  /** A ban phase after some picks are played. */
  secondBan: boolean
  secondBanAfter: string
  secondBanCount: string
  secondBanFirst: SecondBanFirst
  /** What the roll winner gets after `!roll`. */
  rollOutcome: RollOutcome
  /** Max consecutive picks of the same mod family (empty = unlimited). */
  maxSameModPickStreak: string
  /** Max consecutive bans of the same mod family (empty = unlimited). */
  maxSameModBanStreak: string
  lineupLockMin: string
  lateBanMin: string
  autoForfeitMin: string
  mpTeamMode: string
  mpWinCondition: string
  mpExtraSlots: string
}

export const DEFAULT_RULE_ORDER = "abab"
export const DEFAULT_TEAM_MODE = "TeamVs"
export const DEFAULT_WIN_CONDITION = "Score"

export const EMPTY_RULE_EXTRAS: RuleExtras = {
  warmups: true,
  protectOrder: DEFAULT_RULE_ORDER,
  banOrder: DEFAULT_RULE_ORDER,
  doublePick: false,
  doubleBan: false,
  blindProtects: false,
  tierBan: "",
  tierBansPerTeam: "1",
  secondBan: false,
  secondBanAfter: "4",
  secondBanCount: "1",
  secondBanFirst: "last_map_loser",
  rollOutcome: DEFAULT_ROLL_OUTCOME,
  maxSameModPickStreak: "",
  maxSameModBanStreak: "",
  lineupLockMin: "",
  lateBanMin: "",
  autoForfeitMin: "",
  mpTeamMode: DEFAULT_TEAM_MODE,
  mpWinCondition: DEFAULT_WIN_CONDITION,
  mpExtraSlots: "",
}

type Rec = Record<string, unknown>

const rec = (value: unknown): Rec =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : {}
const text = (value: unknown) => (value == null ? "" : String(value))
const minutes = (seconds: unknown) => {
  const value = Number(seconds)
  return Number.isFinite(value) && value > 0 ? String(Math.round((value / 60) * 100) / 100) : ""
}

function asRollOutcome(value: unknown): RollOutcome | "" {
  const raw = text(value)
  return (ROLL_OUTCOMES as readonly string[]).includes(raw) ? (raw as RollOutcome) : ""
}

/** Reads the extras from round settings or edition match rules (`primary` wins over `fallback`). */
export function readRuleExtras(primary: unknown, fallback?: unknown): RuleExtras {
  const first = rec(primary)
  const second = rec(fallback)
  const pick = <T>(read: (source: Rec) => T, empty: (value: T) => boolean): T => {
    const value = read(first)
    return empty(value) ? read(second) : value
  }
  const draft = (source: Rec) => rec(source.draft)
  const timers = (source: Rec) => rec(source.timers)
  const mp = (source: Rec) => rec(source.mp)
  const flag = (source: Rec) => (typeof source.warmups === "boolean" ? source.warmups : undefined)
  const boolFlag = (source: Rec, key: string) =>
    typeof draft(source)[key] === "boolean" ? (draft(source)[key] as boolean) : undefined
  // A round stores `null` to drop the tier ban of the edition.
  const tierBan = rec(draft(first).tierBan !== undefined ? draft(first).tierBan : draft(second).tierBan)
  // `null` drops the second ban phase of the edition, like the tier ban.
  const secondBan = secondBanSchema.safeParse(
    draft(first).secondBan !== undefined ? draft(first).secondBan : draft(second).secondBan,
  ).data
  return {
    warmups: flag(first) ?? flag(second) ?? true,
    protectOrder: pick((s) => text(draft(s).protectOrder), (v) => !v) || DEFAULT_RULE_ORDER,
    banOrder: pick((s) => text(draft(s).banOrder), (v) => !v) || DEFAULT_RULE_ORDER,
    doublePick: pick((s) => boolFlag(s, "doublePick"), (v) => v === undefined) ?? false,
    doubleBan: pick((s) => boolFlag(s, "doubleBan"), (v) => v === undefined) ?? false,
    blindProtects: boolFlag(first, "blindProtects") ?? boolFlag(second, "blindProtects") ?? false,
    tierBan: text(tierBan.tier),
    tierBansPerTeam: text(tierBan.perTeam) || "1",
    secondBan: Boolean(secondBan),
    secondBanAfter: text(secondBan?.afterPicks) || EMPTY_RULE_EXTRAS.secondBanAfter,
    secondBanCount: text(secondBan?.bansPerTeam) || EMPTY_RULE_EXTRAS.secondBanCount,
    secondBanFirst: secondBan?.first ?? EMPTY_RULE_EXTRAS.secondBanFirst,
    rollOutcome:
      pick((s) => asRollOutcome(s.rollOutcome ?? draft(s).rollOutcome), (v) => !v)
      || DEFAULT_ROLL_OUTCOME,
    maxSameModPickStreak: pick(
      (s) => text(draft(s).maxSameModPickStreak),
      (v) => !v,
    ),
    maxSameModBanStreak: pick(
      (s) => text(draft(s).maxSameModBanStreak),
      (v) => !v,
    ),
    lineupLockMin: pick((s) => minutes(timers(s).lineupLockSec), (v) => !v),
    lateBanMin: pick((s) => minutes(timers(s).lateBanSec), (v) => !v),
    autoForfeitMin: pick((s) => minutes(timers(s).autoForfeitSec), (v) => !v),
    mpTeamMode:
      pick((s) => text(mp(s).teamMode ?? mp(s).team_mode), (v) => !v) || DEFAULT_TEAM_MODE,
    mpWinCondition:
      pick((s) => text(mp(s).winCondition ?? mp(s).win_condition), (v) => !v) || DEFAULT_WIN_CONDITION,
    mpExtraSlots: pick((s) => text(mp(s).extraSlots ?? mp(s).extra_slots), (v) => !v),
  }
}

export type RuleExtrasPatch = {
  warmups: boolean
  draft: Rec
  timers: Rec
  mp: Rec
  rollOutcome?: RollOutcome
}

function setOrDelete(target: Rec, key: string, value: unknown) {
  if (value === undefined || value === "" || value === false) delete target[key]
  else target[key] = value
}

const seconds = (value: string) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 60) : undefined
}

const streakLimit = (value: string) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined
}

/** Merges the extras into the previous draft / timers / mp settings; emptied fields are removed. */
export function applyRuleExtras(previous: unknown, extras: RuleExtras): RuleExtrasPatch {
  const base = rec(previous)
  const draft = { ...rec(base.draft) }
  const timers = { ...rec(base.timers) }
  const mp = { ...rec(base.mp) }
  setOrDelete(draft, "protectOrder", extras.protectOrder)
  setOrDelete(draft, "banOrder", extras.banOrder)
  setOrDelete(draft, "doublePick", extras.doublePick || undefined)
  setOrDelete(draft, "doubleBan", extras.doubleBan || undefined)
  // Always written: a round has to be able to turn off what the edition turned on.
  draft.blindProtects = extras.blindProtects
  draft.tierBan = extras.tierBan
    ? { tier: extras.tierBan, perTeam: streakLimit(extras.tierBansPerTeam) ?? 1 }
    : null
  draft.secondBan = extras.secondBan
    ? {
        afterPicks: Math.min(12, streakLimit(extras.secondBanAfter) ?? 1),
        bansPerTeam: Math.min(4, streakLimit(extras.secondBanCount) ?? 1),
        first: extras.secondBanFirst,
      }
    : null
  setOrDelete(draft, "maxSameModPickStreak", streakLimit(extras.maxSameModPickStreak))
  setOrDelete(draft, "maxSameModBanStreak", streakLimit(extras.maxSameModBanStreak))
  setOrDelete(timers, "lineupLockSec", seconds(extras.lineupLockMin))
  setOrDelete(timers, "lateBanSec", seconds(extras.lateBanMin))
  setOrDelete(timers, "autoForfeitSec", seconds(extras.autoForfeitMin))
  setOrDelete(mp, "teamMode", extras.mpTeamMode.trim())
  setOrDelete(mp, "winCondition", extras.mpWinCondition.trim())
  const slots = Number(extras.mpExtraSlots)
  setOrDelete(mp, "extraSlots", extras.mpExtraSlots.trim() && Number.isFinite(slots) ? Math.max(0, Math.floor(slots)) : undefined)
  return {
    warmups: extras.warmups,
    draft,
    timers,
    mp,
    rollOutcome: extras.rollOutcome || DEFAULT_ROLL_OUTCOME,
  }
}

/** Win condition is first-to; best-of is the same series (FT3 = Bo5). */
export function bestOfFromFirstTo(firstTo: number): number {
  const n = Math.floor(firstTo)
  if (!Number.isFinite(n) || n < 1) return 1
  return n * 2 - 1
}

/** Prefer stored firstTo; if only bestOf exists, derive FT = ceil(Bo / 2). */
export function firstToFromSeries(firstTo: unknown, bestOf: unknown, fallback = 3): number {
  const ft = Number(firstTo)
  if (Number.isFinite(ft) && ft >= 1) return Math.floor(ft)
  const bo = Number(bestOf)
  if (Number.isFinite(bo) && bo >= 1) return Math.max(1, Math.ceil(bo / 2))
  return fallback
}
