import { type GroupBypassLike } from "@osutourney/contracts/qualifier-advancement"
import { broadcastDraftFrom, EMPTY_BROADCAST_TEMPLATES, type BroadcastTemplatesDraft } from "@/components/broadcast-templates-fields"
import { asRecord } from "@/lib/format-record"
import {
  bestOfFromFirstTo,
  EMPTY_RULE_EXTRAS,
  firstToFromSeries,
  readRuleExtras,
  type RuleExtras,
} from "@/lib/rule-extras"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export type Row = Record<string, unknown>

/** The 11 autoreferee timers, in wireframe order, with the autoreferee defaults (seconds). */
export const TIMER_DEFAULTS = {
  joinSec: 600,
  warmupVoteSec: 180,
  warmupPickSec: 120,
  downloadReadySec: 120,
  downloadGraceSec: 120,
  draftActionSec: 120,
  rollChoiceSec: 120,
  abortGraceSec: 30,
  playerLagAbortSec: 120,
  abortReadySec: 90,
  qualCloseSec: 60,
  timeoutSec: 120,
} as const

export type TimerKey = keyof typeof TIMER_DEFAULTS

export const TIMER_KEYS = Object.keys(TIMER_DEFAULTS) as TimerKey[]

export const WARMUP_TIMERS: readonly TimerKey[] = ["warmupVoteSec", "warmupPickSec"]

export type Draft = {
  format: string
  lineupMode: string
  bestOf: string
  bans: string
  protects: string
  maxAborts: string
  timeoutsPerTeam: string
  optionalTb: boolean
  qualPoolRuns: string
  timers: Record<TimerKey, string>
  extras: RuleExtras
  broadcast: BroadcastTemplatesDraft
}

/** One read-only "how many advance" line per qualifier division. */
export type TopNLine = { id: string; name: string; text: string; missing: boolean }

export const text = (value: unknown, fallback: string) => (value == null || value === "" ? fallback : String(value))

export function defaultDraft(): Draft {
  return {
    format: "team_match",
    lineupMode: "strict",
    bestOf: "5",
    bans: "2",
    protects: "1",
    maxAborts: "2",
    timeoutsPerTeam: "1",
    optionalTb: true,
    qualPoolRuns: "1",
    timers: Object.fromEntries(TIMER_KEYS.map((key) => [key, String(TIMER_DEFAULTS[key])])) as Record<TimerKey, string>,
    extras: EMPTY_RULE_EXTRAS,
    broadcast: EMPTY_BROADCAST_TEMPLATES,
  }
}

export function draftFrom(rules: Row): Draft {
  const base = defaultDraft()
  const timers = asRecord(rules.timers) ?? {}
  const draft = asRecord(rules.draft) ?? {}
  const snake = (key: string) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)
  return {
    format: text(rules.format, base.format),
    lineupMode: text(rules.lineupMode, base.lineupMode),
    bestOf: String(bestOfFromFirstTo(firstToFromSeries(draft.firstTo, draft.bestOf, 3))),
    bans: text(draft.bansPerTeam, base.bans),
    protects: text(draft.protectsPerTeam, base.protects),
    maxAborts: text(rules.maxAbortsPerMap, base.maxAborts),
    timeoutsPerTeam: text(rules.timeoutsPerTeam, base.timeoutsPerTeam),
    optionalTb: rules.optionalTb !== false,
    qualPoolRuns: text(rules.qualPoolRuns, base.qualPoolRuns),
    timers: Object.fromEntries(
      TIMER_KEYS.map((key) => {
        const stored = timers[key] ?? timers[snake(key)] ?? (key === "qualCloseSec" ? rules.qualCloseSec : undefined)
        return [key, text(stored, String(TIMER_DEFAULTS[key]))]
      }),
    ) as Record<TimerKey, string>,
    extras: readRuleExtras(rules),
    broadcast: broadcastDraftFrom(rules),
  }
}

/** Stored advancement without a manual `topN` (that value is computed now). */
export function advancementWithoutTopN(value: unknown): Row {
  const advancement: Row = { ...(asRecord(value) ?? {}) }
  delete advancement.topN
  return advancement
}

export function groupBypassFrom(editionSettings: unknown): GroupBypassLike | undefined {
  return readStoredEditionSettings(editionSettings).structure?.groupBypass as GroupBypassLike | undefined
}
