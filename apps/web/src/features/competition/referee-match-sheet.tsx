"use client"

import {
  Button,
  IconButton,
  Panel,
  Text,
  StepButton,
  Steps,
} from "@osutourney/ui"
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react"
import type { ReactNode, SetStateAction } from "react"
import { LobbyImportScores } from "@/features/competition/lobby-import-scores"
import { RefereeStateRail } from "@/components/referee-state-rail"
import { asRecordArray } from "@/lib/format-record"
import { SheetBroadcast } from "@/features/competition/referee-sheet/sheet-broadcast"
import { RefereeCollapse } from "@/components/referee-collapse"
import { RefereeLobbyControlsCopy } from "@/components/referee-lobby-controls-copy"
import { RefereeRulesStrip } from "@/components/referee-rules-strip"
import { SheetSetupColumn } from "@/features/competition/referee-sheet/sheet-setup-column"
import { SheetDraftColumn } from "@/features/competition/referee-sheet/sheet-draft-column"
import { SheetResultPanel } from "@/features/competition/referee-sheet/sheet-result-panel"
import { useRefereeMatchSheet } from "./use-referee-match-sheet"

export function RefereeMatchSheet({
  lobby,
  lobbyId,
  matchId,
  editionId,
  round: roundProp = null,
  homeId: homeIdProp,
  awayId: awayIdProp,
  teamLabel: teamLabelProp,
  /** Bracket / edition match index (`#N`) — never the DB id. */
  matchIndex: matchIndexProp,
  finished = false,
  onChanged,
  showWbd = true,
  alert,
  setupExtra,
}: {
  lobby: Record<string, unknown>
  lobbyId: string
  matchId: string
  editionId: string
  round?: Record<string, unknown> | null
  homeId?: string
  awayId?: string
  teamLabel?: (id: string) => string
  matchIndex?: number | null
  finished?: boolean
  onChanged?: () => void
  showWbd?: boolean
  /** Shown on every step, above the flow (autoreferee take-over). */
  alert?: ReactNode
  /** Lobby setup that belongs to the first step (staff, invites, autoreferee). */
  setupExtra?: ReactNode
}) {
  const {
    t,
    lng,
    qc,
    homeId,
    awayId,
    home,
    away,
    draft,
    step,
    facts,
    slotColors,
    skipDraft,
    mapScoresQuery,
    mapWinners,
    closeAdvance,
    slotOf,
    name,
    whenLabel,
    mpIdRaw,
    mpIdDraft,
    setMpIdDraft,
    setupOpen,
    setSetupOpen,
    flowStep,
    setFlowStep,
    poolId,
    poolRows,
    maps,
    beatmaps,
    poolLoading,
    setPoolOverride,
    referees,
    streamers,
    redRoster,
    blueRoster,
    redPlayers,
    bluePlayers,
    isQualifier,
    qualifierTeams,
    allPlayers,
    homeCaptainId,
    awayCaptainId,
    addTeamId,
    setAddTeamId,
    addTeamOptions,
    addTeamMut,
    removeTeamMut,
    score,
    lobbyFinished,
    stageLabel,
    results,
    lastPick,
    timerSec,
    formatLabel,
    chatPrompt,
    streamInput,
    lobbySize,
    setCmd,
    sideLabel,
    saveMp,
    run,
    startDraft,
    startSide,
    chooseAfterRoll,
    addrefBlock,
    pickMap,
    wbd,
    inviteBlock,
    flowSteps,
    playWinner,
    lobbyClosed,
  } = useRefereeMatchSheet({ lobby, lobbyId, matchId, editionId, round: roundProp, homeId: homeIdProp, awayId: awayIdProp, teamLabel: teamLabelProp, matchIndex: matchIndexProp, finished, onChanged, showWbd })

  const stepIndex = flowSteps.findIndex((item) => item.id === flowStep)
  const previous = flowSteps[stepIndex - 1]
  const next = flowSteps[stepIndex + 1]
  const stepDone = {
    setup: Boolean(mpIdRaw),
    draft: draft?.status === "finished" || draft?.status === "playing",
    scores: Boolean(mapScoresQuery.data && asRecordArray(mapScoresQuery.data).length > 0),
    finish: lobbyClosed,
  }
  const playing = flowStep === "draft" || flowStep === "scores"

  return (
    <div className="referee-workspace">
      {alert}

      <div className="referee-workspace__flow">
        <Steps aria-label={t("dashboard:referee.flow.title")}>
          {flowSteps.map((item, index) => (
            <StepButton
              key={item.id}
              index={index}
              label={item.label}
              active={flowStep === item.id}
              done={stepDone[item.id]}
              onClick={() => setFlowStep(item.id)}
            />
          ))}
        </Steps>
      </div>

      <div className="referee-workspace__bento referee-workspace__bento--web">
        <div className="referee-workspace__main">
          {flowStep === "setup" ? (
            <>
              {!mpIdRaw ? (
                <Text className="referee-sheet__mp-warn">{t("dashboard:referee.missingMpLink")}</Text>
              ) : null}
              {setupExtra}
            </>
          ) : null}

          {playing ? <RefereeStateRail text={chatPrompt} /> : null}
          {flowStep === "setup" || playing ? (
            <RefereeLobbyControlsCopy
              lobbyName={name}
              preferredTimerSec={timerSec}
              setRulesCommand={setCmd}
            />
          ) : null}

      {flowStep === "setup" ? (
      <SheetSetupColumn
        t={t}
        isQualifier={isQualifier}
        stageLabel={stageLabel}
        qualifierTeams={qualifierTeams}
        home={home}
        away={away}
        whenLabel={whenLabel}
        mpIdDraft={mpIdDraft}
        setMpIdDraft={(value: SetStateAction<string>) => {
          setFlowStep("setup")
          setMpIdDraft(value)
        }}
        saveMp={saveMp}
        mpIdRaw={mpIdRaw}
        addTeamId={addTeamId}
        setAddTeamId={setAddTeamId}
        addTeamOptions={addTeamOptions}
        lobbyFinished={lobbyFinished}
        addTeamMut={addTeamMut}
        inviteBlock={inviteBlock}
        removeTeamMut={removeTeamMut}
        redRoster={redRoster}
        homeCaptainId={homeCaptainId}
        redPlayers={redPlayers}
        blueRoster={blueRoster}
        awayCaptainId={awayCaptainId}
        bluePlayers={bluePlayers}
        setupOpen={setupOpen}
        setSetupOpen={setSetupOpen}
        name={name}
        setCmd={setCmd}
        lobbySize={lobbySize}
        facts={facts}
        referees={referees}
        allPlayers={allPlayers}
        streamers={streamers}
        addrefBlock={addrefBlock}
      />
      ) : null}

      {flowStep === "draft" && !skipDraft ? (
        <SheetDraftColumn
          home={home}
          score={score}
          away={away}
          formatLabel={formatLabel}
          t={t}
          step={step}
          sideLabel={sideLabel}
          timerSec={timerSec}
          draft={draft}
          run={run}
          startDraft={startDraft}
          chatPrompt={chatPrompt}
          lastPick={lastPick}
          beatmaps={beatmaps}
          slotOf={slotOf}
          poolId={poolId}
          setPoolOverride={setPoolOverride}
          poolRows={poolRows}
          maps={maps}
          poolLoading={poolLoading}
          lobbyFinished={lobbyFinished}
          facts={facts}
          slotColors={slotColors}
          startSide={startSide}
          chooseAfterRoll={chooseAfterRoll}
          pickMap={pickMap}
          playWinner={playWinner}
          mapWinners={mapWinners}
          lng={lng}
        />
      ) : null}

      {flowStep === "scores" ? (
        <div className="referee-sheet">
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:lobby.importScoresTitle")}</Text>
            </Panel.Header>
            <Panel.Body>
              <LobbyImportScores
                lobbyId={lobbyId}
                editionId={editionId}
                matchId={matchId}
                freemodEnabled={Boolean(facts.fmRules)}
                defaultMatchId={mpIdRaw}
                onImported={() => {
                  void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
                  void qc.invalidateQueries({ queryKey: ["match-scores", matchId] })
                  onChanged?.()
                }}
              />
            </Panel.Body>
          </Panel>
        </div>
      ) : null}

      {flowStep === "finish" ? (
        <SheetResultPanel
          t={t}
          closeAdvance={closeAdvance}
          lobbyFinished={lobbyFinished}
          lobbyClosed={lobbyClosed}
          showWbd={showWbd}
          homeId={homeId}
          awayId={awayId}
          wbd={wbd}
          home={home}
          away={away}
        />
      ) : null}

          <nav className="referee-workspace__nav" aria-label={t("dashboard:referee.flow.title")}>
            {previous ? (
              <IconButton
                variant="ghost"
                aria-label={t("dashboard:referee.flow.back", { step: previous.label })}
                onClick={() => setFlowStep(previous.id)}
              >
                <IconArrowLeft aria-hidden />
              </IconButton>
            ) : null}
            {next ? (
              <Button size="sm" variant="secondary" onClick={() => setFlowStep(next.id)}>
                {t("dashboard:referee.flow.next", { step: next.label })}
                <IconArrowRight aria-hidden />
              </Button>
            ) : null}
          </nav>

      {flowStep === "setup" || flowStep === "finish" ? (
        <SheetBroadcast t={t} streamInput={streamInput} facts={facts} results={results} />
      ) : null}

          <RefereeCollapse
            title={t("dashboard:referee.rules.title")}
            hint={t("dashboard:referee.rules.hint")}
          >
            <RefereeRulesStrip bare facts={facts} slotColors={slotColors} />
          </RefereeCollapse>
        </div>
      </div>
    </div>
  )
}
