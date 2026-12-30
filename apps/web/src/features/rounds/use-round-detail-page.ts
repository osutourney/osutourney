"use client"

import { rowsOf } from "@/lib/paged-list"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { broadcastPatchFrom } from "@/components/broadcast-templates-fields"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { listRounds, patchRound } from "@/features/competition/api"
import { isLosersRoundCode, roundCodeLabel, type RoundCode } from "@/features/competition/round-options"
import { getEdition } from "@/lib/dashboard-api"
import { sameDraft } from "@/features/settings/settings-card"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { useEditionTimezone } from "@/hooks/use-edition-timezone"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { withoutRoundRules } from "@/lib/round-rules"
import { fromTimezoneInputValue } from "@/lib/tournament-timezone"
import {
  applyRuleExtras,
  bestOfFromFirstTo,
  coerceRollOutcome,
  firstToFromSeries,
  rollOutcomesForDraft,
} from "@/lib/rule-extras"
import type { RoundDraft } from "@/features/rounds/round-draft"
import { roundDraftFrom, EMPTY_ROUND_DRAFT, text } from "@/features/rounds/round-detail-model"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useRoundDetailPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const { tournament_id, edition_id, round_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    round_id: string
  }>()
  const editionIdNum = toEntityId(edition_id)
  useEditionRealtime(edition_id, ["rounds", "divisions"], ["round", "division", "structure"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false

  const rounds = useQuery({ queryKey: ["rounds", edition_id], queryFn: () => listRounds(editionIdNum) })
  const mappools = useQuery({ queryKey: ["mappools", edition_id], queryFn: () => listMappools(edition_id) })
  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const divisions = useQuery({
    queryKey: ["divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const showDivision = multiDivision && divisionRows.length > 1

  const round = useMemo(
    () => (rowsOf(rounds.data)).find((row) => String(row.id) === round_id) ?? null,
    [rounds.data, round_id],
  )
  const editionSettings = readStoredEditionSettings(edition.data?.settings)
  const defaults = asRecord(editionSettings.match_rules ?? editionSettings.matchRules) ?? {}
  const editionTeamSize = Number(
    edition.data?.teamSize ?? defaults.playersPerSide,
  ) || 1
  const isLive = asRecord(editionSettings.structure)?.pace === "live"

  const timezone = useEditionTimezone(edition_id)
  const baseline = useMemo(() => (round ? roundDraftFrom(round, defaults, timezone) : null),
    // `defaults` is derived from the edition query; re-seed when the round or the edition changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round, edition.data, timezone])
  const [form, setForm] = useState<RoundDraft>(EMPTY_ROUND_DRAFT)
  useEffect(() => {
    if (baseline) setForm(baseline)
  }, [baseline])
  const patch = (partial: Partial<RoundDraft>) => setForm((current) => ({ ...current, ...partial }))
  const dirty = baseline != null && !sameDraft(form, baseline)
  const {
    enabled,
    format,
    code,
    type,
    divisionId,
    mappoolId,
    statsVisibility,
    startsAt,
    endsAt,
    rulesMode,
    playersPerSide,
    lineupMode,
    qualPoolRuns,
    teamsPerLobby,
    requireFullRoster,
    scoringMode,
    seedingMethod,
    preset,
    bestOf,
    bans,
    protects,
    extras,
    broadcast,
    followsStage,
  } = form
  const setDraftCount = (partial: Partial<Pick<RoundDraft, "bans" | "protects">>) =>
    setForm((current) => {
      const next = { ...current, ...partial }
      return {
        ...next,
        extras: {
          ...next.extras,
          rollOutcome: coerceRollOutcome(
            next.extras.rollOutcome,
            rollOutcomesForDraft(Number(next.bans) || 0, Number(next.protects) || 0),
          ),
        },
      }
    })

  const isQualifier = format === "qualifier" || type === "qualifiers"
  const playsAll = format === "qualifier" || format === "play_all"
  const roundSide = String((asRecord(round?.settings) ?? {}).side ?? "")
  const isLosersRound =
    roundSide === "losers" || roundSide === "loser" || isLosersRoundCode(code)
  const stageCode = text(asRecord(round?.settings)?.stageCode)
  /** Mappool, dates and rules are copied from the winners stage by the server. */
  const inheritsStage = stageCode !== "" && followsStage

  const save = useMutation({
    mutationFn: async () => {
      if (!round) return
      const previous = asRecord(round.settings) ?? {}
      const baseGeneral = withoutRoundRules(previous)
      delete baseGeneral.mappool_id
      delete baseGeneral.mappoolId
      const general = {
        ...baseGeneral,
        format,
        enabled,
        statsVisibility,
        ...(code ? { code } : {}),
        ...(type ? { type } : {}),
        ...(mappoolId ? { mappool_id: Number(mappoolId) } : {}),
        ...(stageCode ? { stageOverride: !followsStage } : {}),
      }
      const extraPatch = applyRuleExtras(previous, extras)
      const broadcastOverride = broadcastPatchFrom(broadcast)
      const overrides = {
        ...(playersPerSide ? { playersPerSide: Number(playersPerSide) } : {}),
        ...(lineupMode ? { lineupMode } : {}),
        ...(playsAll ? { requireFullRosterPerGame: requireFullRoster } : {}),
        ...(playsAll && teamsPerLobby ? { teamsPerLobby: Number(teamsPerLobby) } : {}),
        ...(qualPoolRuns ? { qualPoolRuns: Number(qualPoolRuns) } : {}),
        ...(isQualifier ? { scoringMode, seedingMethod } : {}),
        ...(isQualifier && qualPoolRuns ? { poolAttempts: Number(qualPoolRuns) } : {}),
        draft: {
          ...(asRecord(previous.draft) ?? {}),
          preset,
          ...(bestOf
            ? (() => {
                const firstTo = firstToFromSeries(undefined, Number(bestOf))
                return { firstTo, bestOf: bestOfFromFirstTo(firstTo) }
              })()
            : {}),
          ...(bans ? { bansPerTeam: Number(bans) } : {}),
          ...(protects ? { protectsPerTeam: Number(protects) } : {}),
          ...extraPatch.draft,
        },
        timers: extraPatch.timers,
        mp: extraPatch.mp,
        warmups: extraPatch.warmups,
        ...(extraPatch.rollOutcome ? { rollOutcome: extraPatch.rollOutcome } : {}),
        ...(broadcastOverride ? { broadcast: broadcastOverride } : {}),
      }
      const derivedName =
        isLosersRound || isLosersRoundCode(code)
          ? labelOf(round)
          : code
            ? roundCodeLabel(code as RoundCode)
            : labelOf(round)
      await patchRound(String(round.id), {
        name: derivedName,
        settings: rulesMode === "custom" ? { ...general, ...overrides } : general,
        ...(divisionId ? { division_id: Number(divisionId) } : {}),
        // Only what changed: an emptied date is removed.
        ...(!isLive && startsAt !== baseline?.startsAt
          ? { startsAt: fromTimezoneInputValue(startsAt, timezone) }
          : {}),
        ...(!isLive && endsAt !== baseline?.endsAt
          ? { endsAt: fromTimezoneInputValue(endsAt, timezone) }
          : {}),
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:structure.roundUpdated"))
      void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
      void qc.invalidateQueries({ queryKey: ["mappools", edition_id] })
      void qc.invalidateQueries({ queryKey: ["star-summaries", edition_id] })
    },
    onError: (error) => notify.error(error),
  })

  return {
    t,
    round_id,
    editionIdNum,
    rounds,
    mappools,
    edition,
    divisionRows,
    showDivision,
    round,
    editionSettings,
    defaults,
    editionTeamSize,
    isLive,
    baseline,
    setForm,
    patch,
    dirty,
    enabled,
    format,
    code,
    type,
    divisionId,
    mappoolId,
    statsVisibility,
    startsAt,
    endsAt,
    rulesMode,
    playersPerSide,
    lineupMode,
    qualPoolRuns,
    teamsPerLobby,
    requireFullRoster,
    scoringMode,
    seedingMethod,
    preset,
    bestOf,
    bans,
    protects,
    extras,
    broadcast,
    followsStage,
    setDraftCount,
    isQualifier,
    playsAll,
    isLosersRound,
    stageCode,
    inheritsStage,
    save,
  }
}

export type RoundDetailPageModel = ReturnType<typeof useRoundDetailPage>
