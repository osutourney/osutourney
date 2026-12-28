import { type BroadcastTemplatesDraft } from '@/components/broadcast-templates-fields';
import { type RuleExtras } from '@/lib/rule-extras';

export type Row = Record<string, unknown>

export type RoundDraft = {
  enabled: boolean
  format: string
  code: string
  type: string
  divisionId: string | null
  mappoolId: string | null
  statsVisibility: "private" | "public"
  startsAt: string
  endsAt: string
  rulesMode: "inherit" | "custom"
  playersPerSide: string
  lineupMode: string
  qualPoolRuns: string
  teamsPerLobby: string
  requireFullRoster: boolean
  scoringMode: string
  seedingMethod: string
  preset: string
  bestOf: string
  bans: string
  protects: string
  extras: RuleExtras
  broadcast: BroadcastTemplatesDraft
  /** Losers rounds: same mappool, dates and rules as their winners stage. */
  followsStage: boolean
}
