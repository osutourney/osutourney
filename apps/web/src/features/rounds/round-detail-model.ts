import { broadcastDraftFrom, EMPTY_BROADCAST_TEMPLATES } from "@/components/broadcast-templates-fields"
import { roundFormatForCode, roundTypeForCode } from "@/features/competition/round-options"
import { asRecord } from "@/lib/format-record"
import { hasRoundRuleOverrides } from "@/lib/round-rules"
import { toTimezoneInputValue } from "@/lib/tournament-timezone"
import {
  bestOfFromFirstTo,
  EMPTY_RULE_EXTRAS,
  firstToFromSeries,
  readRuleExtras,
} from "@/lib/rule-extras"
import type { Row, RoundDraft } from "@/features/rounds/round-draft"

export const text = (value: unknown) => (value == null ? "" : String(value))

export const textOr = (value: unknown, fallback: string) => text(value) || fallback

export const EMPTY_ROUND_DRAFT: RoundDraft = {
  enabled: true,
  format: "team_match",
  code: "",
  type: "",
  divisionId: null,
  mappoolId: null,
  statsVisibility: "private",
  startsAt: "",
  endsAt: "",
  rulesMode: "inherit",
  playersPerSide: "",
  lineupMode: "",
  qualPoolRuns: "",
  teamsPerLobby: "",
  requireFullRoster: false,
  scoringMode: "best_game",
  seedingMethod: "cumulative_score",
  preset: "classic",
  bestOf: "",
  bans: "",
  protects: "",
  extras: EMPTY_RULE_EXTRAS,
  broadcast: EMPTY_BROADCAST_TEMPLATES,
  followsStage: false,
}

/** Editable draft of a round: its own settings, falling back to the edition defaults. */
export function roundDraftFrom(round: Row, defaults: Row, timezone: string): RoundDraft {
  const settings = asRecord(round.settings) ?? {}
  const draft = asRecord(settings.draft) ?? {}
  const template = asRecord(defaults.draft) ?? {}
  const roundCode = text(settings.code)
  return {
    enabled: settings.enabled !== false,
    format: textOr(settings.format, roundCode ? roundFormatForCode(roundCode) : "team_match"),
    code: roundCode,
    type: textOr(settings.type, roundCode ? roundTypeForCode(roundCode) : ""),
    divisionId:
      round.division_id != null || round.divisionId != null ? text(round.division_id ?? round.divisionId) : null,
    // Legacy `hidden` / `staff` (and missing) normalize to private, like the API.
    statsVisibility: settings.statsVisibility === "public" ? "public" : "private",
    mappoolId:
      settings.mappool_id != null || settings.mappoolId != null ? text(settings.mappool_id ?? settings.mappoolId) : null,
    startsAt: toTimezoneInputValue(text(round.startsAt ?? round.starts_at), timezone),
    endsAt: toTimezoneInputValue(text(round.endsAt ?? round.ends_at), timezone),
    rulesMode: hasRoundRuleOverrides(settings) ? "custom" : "inherit",
    // Empty = inherit edition team size; only seed when this round overrides cupo.
    playersPerSide: text(settings.playersPerSide),
    lineupMode: text(settings.lineupMode ?? defaults.lineupMode),
    qualPoolRuns: text(settings.poolAttempts ?? settings.qualPoolRuns ?? defaults.qualPoolRuns),
    teamsPerLobby: text(settings.teamsPerLobby),
    requireFullRoster: settings.requireFullRosterPerGame === true,
    scoringMode: textOr(settings.scoringMode, "best_game"),
    seedingMethod: textOr(settings.seedingMethod, "cumulative_score"),
    preset: textOr(draft.preset ?? template.preset, "classic"),
    bestOf: String(
      bestOfFromFirstTo(firstToFromSeries(draft.firstTo ?? template.firstTo, draft.bestOf ?? template.bestOf)),
    ),
    bans: text(draft.bansPerTeam ?? template.bansPerTeam),
    protects: text(draft.protectsPerTeam ?? template.protectsPerTeam),
    extras: readRuleExtras(settings, defaults),
    broadcast: broadcastDraftFrom(settings),
    followsStage: settings.stageCode != null && settings.stageOverride !== true,
  }
}
