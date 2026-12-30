"use client"

import {
  Panel,
  Text,
  StepButton,
  Steps,
} from "@osutourney/ui"
import { LobbyImportScores } from "@/features/competition/lobby-import-scores"
import { RefereeStateRail } from "@/components/referee-state-rail"
import { asRecordArray } from "@/lib/format-record"
import { SheetScoreboard } from "@/features/competition/referee-sheet/sheet-scoreboard"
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
  } = useRefereeMatchSheet({ lobby, lobbyId, matchId, editionId, round: roundProp, homeId: homeIdProp, awayId: awayIdProp, teamLabel: teamLabelProp, matchIndex: matchIndexProp, finished, onChanged, showWbd })

  return (
    <div className="referee-workspace">
      <SheetScoreboard
        t={t}
        streamInput={streamInput}
        facts={facts}
        results={results}
        slotColors={slotColors}
        name={name}
        timerSec={timerSec}
        setCmd={setCmd}
      />

      <div className="referee-workspace__bento referee-workspace__bento--web">
        <div className="referee-workspace__main">
          <RefereeStateRail text={chatPrompt} />

          {!mpIdRaw ? (
            <Text className="referee-sheet__mp-warn">{t("dashboard:referee.missingMpLink")}</Text>
          ) : null}

          <Steps aria-label={t("dashboard:referee.flow.title")}>
            {flowSteps.map((item, index) => (
              <StepButton
                key={item.id}
                index={index}
                label={item.label}
                active={flowStep === item.id}
                done={
                  item.id === "setup"
                    ? Boolean(mpIdRaw)
                    : item.id === "draft"
                      ? draft?.status === "finished" || draft?.status === "playing"
                      : item.id === "scores"
                        ? Boolean(
                            mapScoresQuery.data && asRecordArray(mapScoresQuery.data).length > 0,
                          )
                        : lobbyFinished
                }
                onClick={() => setFlowStep(item.id)}
              />
            ))}
          </Steps>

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
        setMpIdDraft={setMpIdDraft}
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
          showWbd={showWbd}
          homeId={homeId}
          awayId={awayId}
          wbd={wbd}
          home={home}
          away={away}
        />
      ) : null}
        </div>
      </div>
    </div>
  )
}
