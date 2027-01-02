"use client"

import { getEdition } from "@/lib/dashboard-api"
import type { DraftEditChange } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useRoundPool } from "@/features/competition/bracket-node-rundown"
import { getSeriesDraft, seriesDraftAction } from "@/features/competition/api"
import {
  forcedRollChoice,
  readSeriesDraft,
  type DraftSide,
  type RollChoice,
  type SeriesMapView,
} from "@/features/competition/node-utils"
import { readRuleExtras } from "@/lib/rule-extras"
import { asRecord } from "@/lib/format-record"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useLobbyMatch } from "@/features/competition/use-lobby-match"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { draftSideValue } from "@/features/competition/draft-ui-helpers"

export function useBracketNodeSeriesRundown({
  nodeId,
  editionId,
  round,
  homeId,
  awayId,
  teamLabel,
  lobbies,
  onChanged,
}: {
  nodeId: string
  editionId: string
  round: Record<string, unknown> | null
  homeId: string
  awayId: string
  teamLabel: (id: string) => string
  lobbies: Record<string, unknown>[]
  timezone: string
  onChanged: () => void
  onLobbiesChanged: () => void
  /** Jump to Setup when both teams are still TBD. */
  onGoToSetup?: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()

  const edition = useQuery({ queryKey: ["dash-edition", editionId], queryFn: () => getEdition(editionId) })
  const query = useQuery({
    queryKey: ["series-draft", nodeId],
    queryFn: () => getSeriesDraft(nodeId),
  })
  const series = readSeriesDraft(query.data)
  const firstLobbyMatch = useLobbyMatch(lobbies[0] ? String(lobbies[0].id) : "")
  const draft = series.draft
  const { poolId, poolRows, maps, poolLoading, setPoolOverride } = useRoundPool(
    editionId,
    round,
    draft?.mappool_id != null ? String(draft.mappool_id) : undefined,
  )

  const redLabel = homeId ? teamLabel(homeId) : t("dashboard:competitionFlow.sideRed")
  const blueLabel = awayId ? teamLabel(awayId) : t("dashboard:competitionFlow.sideBlue")
  const sideLabel = (side?: DraftSide) => draftSideValue(side, redLabel, blueLabel, "—")
  const locked = Boolean(series.finalizedAt)
  const step = draft?.phases.find((phase) => phase.status === "active")
  type SeriesFlowStep = "setup" | "draft" | "results" | "finish"
  const [flowStep, setFlowStep] = useState<SeriesFlowStep>("setup")

  const run = useMutation({
    mutationFn: async (job: {
      action: Parameters<typeof seriesDraftAction>[1]
      body?: unknown
      message?: string
    }) => {
      await seriesDraftAction(nodeId, job.action, job.body)
      return job
    },
    onSuccess: (job) => {
      if (job.message) notify.success(job.message)
      void qc.invalidateQueries({ queryKey: ["series-draft", nodeId] })
      onChanged()
    },
    onError: (e) => notify.error(e),
  })

  const rollOutcome = readRuleExtras(
    asRecord(round?.settings) ?? {},
    asRecord(readStoredEditionSettings(edition.data?.settings).match_rules) ??
      readStoredEditionSettings(edition.data?.settings),
  ).rollOutcome

  /** Referee marks the roll winner (no random roll), then applies forced rollOutcome if any. */
  async function startSide(side: DraftSide) {
    await run.mutateAsync({
      action: "roll",
      body: { red: side === "red" ? 100 : 0, blue: side === "blue" ? 100 : 0 },
      message: t("dashboard:competitionFlow.rundown.sideSet"),
    })
    const forced = forcedRollChoice(rollOutcome)
    if (!forced) return
    await run.mutateAsync({
      action: "choice",
      body: { choice: forced },
      message: t("dashboard:competitionFlow.rundown.choiceSaved"),
    })
  }

  function chooseAfterRoll(choice: RollChoice) {
    run.mutate({
      action: "choice",
      body: { choice },
      message: t("dashboard:competitionFlow.rundown.choiceSaved"),
    })
  }

  function pickMap(map: PoolMap, side: DraftSide) {
    if (!step || (step.type !== "protect" && step.type !== "ban" && step.type !== "pick")) return
    run.mutate({
      action: step.type,
      body: { side, beatmap_id: String(map.osuBeatmapId), slot: map.slot },
      message: t(`dashboard:competitionFlow.rundown.did.${step.type}`, { slot: map.slot, team: sideLabel(side) }),
    })
  }

  function editDraft({ beatmap_id, ...change }: DraftEditChange) {
    return run.mutateAsync({
      action: "edit",
      body: { ...change, ...(beatmap_id === undefined ? {} : { beatmap_id: String(beatmap_id) }) },
      message: t("dashboard:referee.draft.edited"),
    })
  }

  async function finalize() {
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.series.finalizeTitle"),
      description: t("dashboard:competitionFlow.series.finalizeConfirm", {
        team: sideLabel(series.winner),
        red: series.score.red,
        blue: series.score.blue,
      }),
      confirmLabel: t("dashboard:competitionFlow.series.finalize"),
    })
    if (!ok) return
    run.mutate({ action: "finalize", message: t("dashboard:competitionFlow.series.finalized") })
  }

  const mapLabel = (map: SeriesMapView) => {
    const pool = maps.find((row) => row.osuBeatmapId === map.beatmap_id)
    const name = pool ? `${pool.slot} ${pool.title}`.trim() : map.slot ?? String(map.beatmap_id ?? "—")
    return map.tiebreaker ? `${name} (${t("dashboard:competitionFlow.rundown.step.tiebreaker")})` : name
  }
  const resultOf = (index: number) => series.results.find((row) => row.index === index)
  const draftComplete = Boolean(draft) && draft!.phases.every((phase) => phase.status === "done")
  const playableMaps = series.maps.filter((map) => map.beatmap_id !== undefined)
  const hasTiebreakerStep = Boolean(draft?.phases.some((phase) => phase.type === "tiebreaker"))
  const tiebreakerSet = playableMaps.some((map) => map.tiebreaker)
  const hasTeams = Boolean(homeId && awayId)

  const flowSteps: { id: SeriesFlowStep; label: string }[] = [
    { id: "setup", label: t("dashboard:referee.flow.setup") },
    { id: "draft", label: t("dashboard:referee.flow.draft") },
    { id: "results", label: t("dashboard:referee.flow.scores") },
    { id: "finish", label: t("dashboard:referee.flow.finish") },
  ]

  return {
    t,
    edition,
    series,
    firstLobbyMatch,
    draft,
    poolId,
    poolRows,
    maps,
    poolLoading,
    setPoolOverride,
    redLabel,
    blueLabel,
    sideLabel,
    locked,
    flowStep,
    setFlowStep,
    run,
    rollOutcome,
    startSide,
    chooseAfterRoll,
    pickMap,
    editDraft,
    finalize,
    mapLabel,
    resultOf,
    draftComplete,
    playableMaps,
    hasTiebreakerStep,
    tiebreakerSet,
    hasTeams,
    flowSteps,
  }
}
