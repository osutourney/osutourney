"use client"

import { Badge, Button, Stack, StepButton, Steps, Text, Toolbar } from "@osutourney/ui"
import { getEdition } from "@/features/dashboard/api"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { DateTimeField } from "@/components/datetime-range-field"
import { DraftBoard } from "@/features/competition/draft-board"
import { EntitySelect } from "@/components/entity-select"
import { NodeRefereeKit } from "@/features/competition/node-referee-kit"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { roundDraftRules, useRoundPool } from "@/features/competition/bracket-node-rundown"
import { StatusChip } from "@/components/status-chip"
import { getSeriesDraft, scheduleLobby, seriesDraftAction } from "@/features/competition/api"
import {
  forcedRollChoice,
  lobbyPlayingSide,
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
import { EditionDateTime } from "@/components/edition-datetime"
import { fromTimezoneInputValue, toTimezoneInputValue } from "@/lib/tournament-timezone"

/** One lobby of an async node with its own schedule (edition timezone). */
function LobbyScheduleRow({
  lobby,
  side,
  teamName,
  timezone,
  onSaved,
}: {
  lobby: Record<string, unknown>
  side: "home" | "away" | ""
  teamName: string
  timezone: string
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const rawSchedule = lobby.scheduledAt ?? lobby.scheduled_at
  const scheduledAt = typeof rawSchedule === "string" ? rawSchedule : null
  const saved = toTimezoneInputValue(scheduledAt, timezone)
  const [value, setValue] = useState(saved)

  const save = useMutation({
    mutationFn: async () => {
      const iso = fromTimezoneInputValue(value, timezone)
      if (!iso) throw new Error(t("dashboard:competitionFlow.series.invalidDate"))
      await scheduleLobby(String(lobby.id), iso)
    },
    onSuccess: () => {
      notify.success(t("dashboard:competitionFlow.series.scheduleSaved", { team: teamName }))
      onSaved()
    },
    onError: (e) => notify.error(e),
  })

  return (
    <div className="node-series__lobby">
      <div className="node-series__lobby-head">
        <strong>{teamName}</strong>
        <span>{side === "home" ? t("dashboard:competitionFlow.home") : t("dashboard:competitionFlow.away")}</span>
        <StatusChip kind="lobby" status={String(lobby.status ?? "")} />
      </div>
      <Toolbar>
        <DateTimeField
          value={value}
          onChange={setValue}
          aria-label={t("dashboard:competitionFlow.series.scheduleFor", { team: teamName })}
          empty={t("common.pickDateTime")}
          min={new Date().toISOString().slice(0, 10)}
        />
        <Button size="sm" loading={save.isPending} disabled={!value || value === saved} onClick={() => save.mutate()}>
          {t("dashboard:competitionFlow.series.saveSchedule")}
        </Button>
      </Toolbar>
      {scheduledAt ? (
        <Text muted>
          <EditionDateTime value={scheduledAt} timezone={timezone} showZone />
        </Text>
      ) : (
        <Text muted>{t("dashboard:competitionFlow.series.unscheduled", { timezone })}</Text>
      )}
    </div>
  )
}

/**
 * Async node rundown: one shared draft for the whole series, played in two lobbies (each with its
 * own schedule). The system imports both lobbies' scores and suggests every map winner; the
 * referee confirms. The series closes at first-to; maps played after that stay informative.
 */
export function BracketNodeSeriesRundown({
  nodeId,
  editionId,
  round,
  homeId,
  awayId,
  teamLabel,
  lobbies,
  timezone,
  matchIndex,
  onChanged,
  onLobbiesChanged,
  onGoToSetup,
}: {
  nodeId: string
  editionId: string
  round: Record<string, unknown> | null
  homeId: string
  awayId: string
  teamLabel: (id: string) => string
  lobbies: Record<string, unknown>[]
  timezone: string
  matchIndex?: number | null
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
  const sideLabel = (side?: DraftSide) =>
    side === "red" ? redLabel : side === "blue" ? blueLabel : "—"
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
    asRecord(asRecord(edition.data?.settings)?.match_rules) ??
      asRecord(edition.data?.settings) ??
      {},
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

  function pickMap(map: PoolMap) {
    if (!step || (step.type !== "protect" && step.type !== "ban" && step.type !== "pick")) return
    const side = step.side ?? "red"
    run.mutate({
      action: step.type,
      body: { side, beatmap_id: String(map.osuBeatmapId), slot: map.slot },
      message: t(`dashboard:competitionFlow.rundown.did.${step.type}`, { slot: map.slot, team: sideLabel(side) }),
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

  return (
    <Stack spacing="tight">
      <Steps aria-label={t("dashboard:referee.flow.title")}>
        {flowSteps.map((item, index) => (
          <StepButton
            key={item.id}
            index={index}
            label={item.label}
            active={flowStep === item.id}
            done={
              item.id === "setup"
                ? lobbies.length > 0 &&
                  lobbies.some((lobby) => lobby.scheduledAt ?? lobby.scheduled_at)
                : item.id === "draft"
                  ? draftComplete
                  : item.id === "results"
                    ? playableMaps.some((map) => map.decided || map.winner)
                    : locked || series.status === "finished"
            }
            onClick={() => setFlowStep(item.id)}
          />
        ))}
      </Steps>

      {flowStep === "setup" ? (
      <div className="node-series__section">
        <h4 className="node-panel__section-title">{t("dashboard:competitionFlow.series.schedulesTitle")}</h4>
        <Text muted>{t("dashboard:competitionFlow.series.schedulesHint")}</Text>
        {lobbies.length === 0 ? (
          <Text muted>{t("dashboard:competitionFlow.rundown.noLobby")}</Text>
        ) : (
          <div className="node-series__lobbies">
            {lobbies.map((lobby) => {
              const side = lobbyPlayingSide(lobby)
              const teamId = side === "away" ? awayId : homeId
              return (
                <LobbyScheduleRow
                  key={`${String(lobby.id)}:${String(lobby.scheduledAt ?? lobby.scheduled_at ?? "")}`}
                  lobby={lobby}
                  side={side}
                  teamName={teamId ? teamLabel(teamId) : labelOf(lobby, "Lobby")}
                  timezone={timezone}
                  onSaved={() => {
                    onLobbiesChanged()
                    onChanged()
                  }}
                />
              )
            })}
          </div>
        )}
      </div>
      ) : null}

      {flowStep === "draft" ? (
      <div className="node-series__section">
        <h4 className="node-panel__section-title">{t("dashboard:competitionFlow.series.draftTitle")}</h4>
        <Text muted>{t("dashboard:competitionFlow.series.draftHint")}</Text>
        <Badge variant="outline">
          {redLabel} {series.score.red} – {series.score.blue} {blueLabel}
        </Badge>

        {!draft ? (
          <Stack spacing="tight">
            {!hasTeams ? (
              <>
                <Text muted>{t("dashboard:competitionFlow.series.needTeams")}</Text>
                {onGoToSetup ? (
                  <Toolbar>
                    <Button size="sm" variant="secondary" onClick={onGoToSetup}>
                      {t("dashboard:competitionFlow.series.goToSetup")}
                    </Button>
                  </Toolbar>
                ) : null}
              </>
            ) : (
              <>
                <Text muted>{t("dashboard:competitionFlow.rundown.notStarted")}</Text>
                <EntitySelect
                  value={poolId || null}
                  onValueChange={(next) => setPoolOverride(next ?? "")}
                  placeholder={t("dashboard:competitionFlow.rundown.pickPool")}
                  options={poolRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
                />
                {!poolId ? <Text muted>{t("dashboard:competitionFlow.rundown.noPool")}</Text> : null}
                <Toolbar>
                  <Button
                    size="sm"
                    loading={run.isPending}
                    onClick={() =>
                      run.mutate({
                        action: "start",
                        body: {
                          ...(poolId ? { mappool_id: Number(poolId) } : {}),
                          rules: roundDraftRules(round, edition.data?.settings),
                        },
                        message: t("dashboard:competitionFlow.rundown.started"),
                      })
                    }
                  >
                    {t("dashboard:competitionFlow.rundown.start")}
                  </Button>
                </Toolbar>
              </>
            )}
          </Stack>
        ) : (
          <DraftBoard
            draft={draft}
            maps={maps}
            poolId={poolId}
            poolLoading={poolLoading}
            poolRows={poolRows}
            onPoolChange={setPoolOverride}
            redLabel={redLabel}
            blueLabel={blueLabel}
            busy={run.isPending}
            locked={locked}
            rollOutcome={rollOutcome}
            onStartSide={(side) => void startSide(side)}
            onChoice={chooseAfterRoll}
            onUndo={() => run.mutate({ action: "undo", message: t("dashboard:competitionFlow.rundown.undone") })}
            onPick={pickMap}
          >
            {hasTiebreakerStep && !locked ? (
              <Stack spacing="tight">
                <Text>{t("dashboard:competitionFlow.series.tiebreakerPrompt")}</Text>
                <EntitySelect
                  size="sm"
                  value={draft.phases.find((phase) => phase.type === "tiebreaker")?.beatmap_id?.toString() ?? null}
                  disabled={run.isPending || maps.length === 0}
                  onValueChange={(next) =>
                    next &&
                    run.mutate({
                      action: "tiebreaker",
                      body: { beatmap_id: next },
                      message: t("dashboard:competitionFlow.series.tiebreakerSet"),
                    })
                  }
                  placeholder={t("dashboard:competitionFlow.series.tiebreakerPick")}
                  options={maps.map((map) => ({
                    value: String(map.osuBeatmapId),
                    label: `${map.slot} ${map.title}`.trim(),
                  }))}
                />
              </Stack>
            ) : null}
          </DraftBoard>
        )}
      </div>
      ) : null}

      {(flowStep === "results" || flowStep === "finish") && draft && draftComplete && playableMaps.length > 0 ? (
        <div className="node-series__section">
          <h4 className="node-panel__section-title">{t("dashboard:competitionFlow.series.resultsTitle")}</h4>
          <Text muted>{t("dashboard:competitionFlow.series.resultsHint")}</Text>
          {hasTiebreakerStep && !tiebreakerSet ? (
            <Text muted>{t("dashboard:competitionFlow.series.tiebreakerMissing")}</Text>
          ) : null}

          <div className="node-series__maps">
            {playableMaps.map((map) => {
              const result = resultOf(map.index)
              const winner = map.winner ?? result?.winner
              return (
                <div
                  key={map.index}
                  className={`node-series__map${map.countsForMatch ? "" : " node-series__map--informative"}`}
                >
                  <div className="node-series__map-head">
                    <strong>{map.index + 1}.</strong>
                    <span>{mapLabel(map)}</span>
                    {map.side ? (
                      <Badge variant="outline">{t("dashboard:competitionFlow.series.pickedBy", { team: sideLabel(map.side) })}</Badge>
                    ) : null}
                    {!map.countsForMatch && map.decided ? (
                      <Badge variant="secondary">{t("dashboard:competitionFlow.series.informative")}</Badge>
                    ) : null}
                  </div>
                  <div className="node-series__map-scores">
                    <span className="node-series__score node-series__score--red">
                      {redLabel}: {result?.scores?.red ?? "—"}
                    </span>
                    <span className="node-series__score node-series__score--blue">
                      {blueLabel}: {result?.scores?.blue ?? "—"}
                    </span>
                    <span>
                      {winner
                        ? t("dashboard:competitionFlow.series.mapWinner", {
                            team: sideLabel(winner),
                            source: t(
                              result?.source === "manual"
                                ? "dashboard:competitionFlow.series.confirmed"
                                : "dashboard:competitionFlow.series.suggested",
                            ),
                          })
                        : t("dashboard:competitionFlow.series.noWinner")}
                    </span>
                  </div>
                  {!locked ? (
                    <Toolbar>
                      {(["red", "blue"] as const).map((side) => (
                        <Button
                          key={side}
                          size="sm"
                          variant={result?.source === "manual" && result.winner === side ? "secondary" : "outline"}
                          loading={run.isPending}
                          onClick={() =>
                            run.mutate({
                              action: "confirm",
                              body: { index: map.index, winner: side },
                              message: t("dashboard:competitionFlow.series.mapConfirmed", {
                                team: side === "red" ? redLabel : blueLabel,
                              }),
                            })
                          }
                        >
                          {t("dashboard:competitionFlow.rundown.wins", { team: side === "red" ? redLabel : blueLabel })}
                        </Button>
                      ))}
                      {result?.source === "manual" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={run.isPending}
                          onClick={() =>
                            run.mutate({
                              action: "confirm",
                              body: { index: map.index, winner: null },
                              message: t("dashboard:competitionFlow.series.suggestionRestored"),
                            })
                          }
                        >
                          {t("dashboard:competitionFlow.series.useSuggestion")}
                        </Button>
                      ) : null}
                    </Toolbar>
                  ) : null}
                </div>
              )
            })}
          </div>

          {!locked && flowStep === "results" ? (
            <Toolbar>
              <Button
                size="sm"
                variant="outline"
                loading={run.isPending}
                onClick={() =>
                  run.mutate({
                    action: "import-scores",
                    message: t("dashboard:competitionFlow.series.scoresImported"),
                  })
                }
              >
                {t("dashboard:competitionFlow.series.importScores")}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setFlowStep("finish")}>
                {t("dashboard:referee.flow.finish")}
              </Button>
            </Toolbar>
          ) : null}
          {!locked && flowStep === "finish" ? (
            <Toolbar>
              <Button
                size="sm"
                loading={run.isPending}
                disabled={series.status !== "finished"}
                onClick={() => void finalize()}
              >
                {t("dashboard:competitionFlow.series.finalize")}
              </Button>
            </Toolbar>
          ) : null}
          {locked ? (
            <Text>
              {t("dashboard:competitionFlow.series.closed", {
                team: sideLabel(series.winner),
                red: series.score.red,
                blue: series.score.blue,
              })}
            </Text>
          ) : null}
          <Text muted>{t("dashboard:competitionFlow.series.statsNote")}</Text>
        </div>
      ) : flowStep === "results" || flowStep === "finish" ? (
        <Text muted>{t("dashboard:competitionFlow.series.resultsHint")}</Text>
      ) : null}

      <NodeRefereeKit
        editionId={editionId}
        lobby={lobbies[0] ?? null}
        matchId={String(firstLobbyMatch.data?.id ?? "")}
        homeId={homeId}
        awayId={awayId}
        teamLabel={teamLabel}
        nodeId={nodeId}
        matchIndex={matchIndex}
        finished={Boolean(series?.finalizedAt) || series?.status === "finished"}
        onChanged={onChanged}
      />
    </Stack>
  )
}
