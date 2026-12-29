import {
  activeDraftStep,
  canChooseAfterRoll,
  needsRollChoice,
  type DraftEntry,
  type DraftSide,
  type NodeDraft,
  type RollChoice,
} from '@osutourney/contracts/node-draft';
import { matchLiveStateText, mpLinkFor, resultsCopypasta } from '@osutourney/contracts/referee-helpers';
import { Badge, Button, Input, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconCheck, IconCopy } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { RemoteBeatmap } from "../../lib/remote-api"
import { ConfirmActionDialog } from "./confirm-action-dialog"
import { DraftMappoolBoard } from "./draft-mappool-board"

type RefereeSheetFlowStep = "draft" | "scores" | "finish"

type RefereeSheetPanelProps = {
  t: (key: RefereeMessageKey) => string
  flowStep: RefereeSheetFlowStep
  redTeamName: string
  blueTeamName: string
  mpId: string | null
  draft: NodeDraft | null
  beatmaps: RemoteBeatmap[]
  draftBusy?: boolean
  mapWinners?: Map<number, DraftSide>
  /** From match rules — drives protect vs ban-only starter labels before draft exists. */
  protectsPerTeam?: number
  /** Edition/round rollOutcome — gates the manual choice prompt. */
  rollOutcome?: string | null
  /** Called after starter side is chosen: start (if needed) + roll (+ forced choice). */
  onStartWithSide: (side: DraftSide) => Promise<void>
  onChoice: (choice: RollChoice) => Promise<void>
  onDraftStep: (
    action: "undo" | "skip",
    body?: Record<string, unknown>,
  ) => Promise<void>
  onDraftMap: (
    action: "protect" | "ban" | "pick",
    side: DraftSide,
    beatmap: RemoteBeatmap,
  ) => Promise<void>
  onDraftPlay: (winner: DraftSide) => void
  onSaveScore?: (red: number, blue: number) => Promise<void>
  onImportScores?: () => Promise<void>
  onLockScores?: () => Promise<void>
  onCloseAdvance?: () => Promise<void>
}

export function RefereeSheetPanel({
  t,
  flowStep,
  redTeamName,
  blueTeamName,
  mpId,
  draft,
  beatmaps,
  draftBusy = false,
  mapWinners,
  protectsPerTeam: protectsPerTeamProp,
  rollOutcome,
  onStartWithSide,
  onChoice,
  onDraftStep,
  onDraftMap,
  onDraftPlay,
  onSaveScore,
  onImportScores,
  onLockScores,
  onCloseAdvance,
}: RefereeSheetPanelProps) {
  const [redScore, setRedScore] = useState(String(draft?.score.red ?? 0))
  const [blueScore, setBlueScore] = useState(String(draft?.score.blue ?? 0))
  const [copied, setCopied] = useState(false)
  const [closeAdvanceOpen, setCloseAdvanceOpen] = useState(false)
  const [closeAdvanceBusy, setCloseAdvanceBusy] = useState(false)
  const [starterSide, setStarterSide] = useState<DraftSide | null>(null)
  const [skipOpen, setSkipOpen] = useState(false)
  const [skipBusy, setSkipBusy] = useState(false)

  useEffect(() => {
    setRedScore(String(draft?.score.red ?? 0))
    setBlueScore(String(draft?.score.blue ?? 0))
  }, [draft?.score.red, draft?.score.blue])

  const teamOf = (entry: DraftEntry) => (entry.side === "red" ? redTeamName : blueTeamName)
  const slotOf = (entry: DraftEntry) => entry.slot ?? String(entry.beatmap_id ?? "?")

  const scoreRed = Number(redScore) || 0
  const scoreBlue = Number(blueScore) || 0
  const copypasta = resultsCopypasta({
    home: redTeamName,
    away: blueTeamName,
    homeScore: scoreRed,
    awayScore: scoreBlue,
    winner:
      scoreRed === scoreBlue ? undefined : scoreRed > scoreBlue ? redTeamName : blueTeamName,
    protects: draft?.protects.map((e) => ({ team: teamOf(e), map: slotOf(e) })),
    bans: draft?.bans.map((e) => ({ team: teamOf(e), map: slotOf(e) })),
    maps: draft?.picks.map((e) => ({ slot: slotOf(e), pickedBy: teamOf(e) })),
    mpLink: mpId ? mpLinkFor(mpId) : undefined,
  })

  async function handleCopy() {
    await navigator.clipboard.writeText(copypasta)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const liveState = matchLiveStateText({
    home: redTeamName,
    away: blueTeamName,
    homeScore: scoreRed,
    awayScore: scoreBlue,
  })

  const sheetTitle =
    flowStep === "draft"
      ? t("flowDraft")
      : flowStep === "scores"
        ? t("flowScores")
        : t("flowFinish")

  const hasRoll = Boolean(draft?.roll)
  const needsStarter = !hasRoll
  const waitingChoice = needsRollChoice(draft, rollOutcome)
  const canRemapChoice = canChooseAfterRoll(draft) && Boolean(draft?.choice)
  const mapsReady = hasRoll && !waitingChoice
  const protectsPerTeam = Number(
    draft?.rules?.protectsPerTeam ?? protectsPerTeamProp ?? 1,
  )
  const hasProtects = protectsPerTeam > 0
  const starterHint = t("pickRollWinnerHint")
  const firstBanChoiceLabel = hasProtects ? t("choiceFirstProtectBan") : t("choiceFirstBan")
  const mapStep = draft ? activeDraftStep(draft) : undefined
  const canSkipTurn =
    mapsReady &&
    mapStep != null &&
    (mapStep.type === "protect" || mapStep.type === "ban" || mapStep.type === "pick")

  useEffect(() => {
    if (hasRoll) setStarterSide(null)
  }, [hasRoll])

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 700 }}>{sheetTitle}</Text>
          {flowStep === "draft" && mapsReady ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={draftBusy || !canSkipTurn}
                onClick={() => setSkipOpen(true)}
              >
                {t("draftSkipTurn")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={draftBusy}
                onClick={() => void onDraftStep("undo")}
              >
                {t("draftUndo")}
              </Button>
            </>
          ) : null}
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          {flowStep === "draft" ? (
            <>
              {needsStarter ? (
                <Stack spacing="tight" className="ref-draft-starter">
                  <Text muted style={{ fontSize: "0.8125rem" }}>
                    {starterHint}
                  </Text>
                  <Toolbar>
                    <Text style={{ fontWeight: 600 }}>{t("whoWonRoll")}</Text>
                    <Button
                      size="sm"
                      variant={starterSide === "red" ? "secondary" : "outline"}
                      disabled={draftBusy}
                      onClick={() => setStarterSide("red")}
                    >
                      {t("rollWinner").replace("{team}", redTeamName)}
                    </Button>
                    <Button
                      size="sm"
                      variant={starterSide === "blue" ? "secondary" : "outline"}
                      disabled={draftBusy}
                      onClick={() => setStarterSide("blue")}
                    >
                      {t("rollWinner").replace("{team}", blueTeamName)}
                    </Button>
                    <Button
                      size="sm"
                      disabled={draftBusy || starterSide == null}
                      onClick={() => {
                        if (!starterSide) return
                        void onStartWithSide(starterSide)
                      }}
                    >
                      {t("draftStart")}
                    </Button>
                  </Toolbar>
                </Stack>
              ) : null}

              {(waitingChoice || canRemapChoice) && draft?.roll?.winner ? (
                <Stack spacing="tight" className="ref-draft-choice">
                  <Text muted style={{ fontSize: "0.8125rem" }}>
                    {t("choosePrompt").replace(
                      "{team}",
                      draft.roll.winner === "red" ? redTeamName : blueTeamName,
                    )}
                  </Text>
                  <Toolbar>
                    <Button
                      size="sm"
                      variant={draft.choice === "first_pick" ? "secondary" : "outline"}
                      disabled={draftBusy}
                      onClick={() => void onChoice("first_pick")}
                    >
                      {t("choiceFirstPick")}
                    </Button>
                    <Button
                      size="sm"
                      variant={draft.choice === "first_protect_ban" ? "secondary" : "outline"}
                      disabled={draftBusy}
                      onClick={() => void onChoice("first_protect_ban")}
                    >
                      {firstBanChoiceLabel}
                    </Button>
                  </Toolbar>
                </Stack>
              ) : null}

              <div className="ref-rundown-summary">
                {draft?.roll?.winner ? (
                  <div className="ref-rundown-row">
                    <span>
                      {t("rollWinner").replace(
                        "{team}",
                        draft.roll.winner === "red" ? redTeamName : blueTeamName,
                      )}
                      {draft.choice
                        ? ` · ${
                            draft.choice === "first_pick"
                              ? t("choiceFirstPick")
                              : firstBanChoiceLabel
                          }`
                        : ""}
                    </span>
                  </div>
                ) : null}
                {draft?.protects.length ? (
                  <div className="ref-rundown-row">
                    <strong>{t("rundownProtects")}:</strong>{" "}
                    <span>
                      {draft.protects.map((e) => `${slotOf(e)} (${teamOf(e)})`).join(" · ")}
                    </span>
                  </div>
                ) : null}
                {draft?.bans.length ? (
                  <div className="ref-rundown-row">
                    <strong>{t("rundownBans")}:</strong>{" "}
                    <span>
                      {draft.bans.map((e) => `${slotOf(e)} (${teamOf(e)})`).join(" · ")}
                    </span>
                  </div>
                ) : null}
              </div>
              {draft && mapsReady ? (
                <div className="ref-draft-steps">
                  {draft.phases
                    .filter((p) => p.type === "protect" || p.type === "ban" || p.type === "pick")
                    .map((phase) => (
                      <span
                        key={phase.index}
                        className={[
                          "ref-draft-steps__step",
                          phase.side ? `ref-draft-steps__step--${phase.side}` : "",
                          phase.status === "active" ? "is-active" : "",
                          phase.status === "done" ? "is-done" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {phase.type === "protect"
                          ? t("actionProtect")
                          : phase.type === "ban"
                            ? t("actionBan")
                            : t("actionPick")}
                        {phase.side ? ` · ${phase.side === "red" ? redTeamName : blueTeamName}` : ""}
                      </span>
                    ))}
                </div>
              ) : null}
              {draft && mapsReady ? (
                <DraftMappoolBoard
                  t={t}
                  draft={draft}
                  beatmaps={beatmaps}
                  redLabel={redTeamName}
                  blueLabel={blueTeamName}
                  busy={draftBusy}
                  mapWinners={mapWinners}
                  onPick={async (bm) => {
                    const step = draft.phases.find((p) => p.status === "active")
                    if (
                      !step ||
                      (step.type !== "protect" && step.type !== "ban" && step.type !== "pick")
                    ) {
                      return
                    }
                    const side = step.side ?? "red"
                    await onDraftMap(step.type, side, bm)
                  }}
                  onPlayWinner={onDraftPlay}
                />
              ) : null}
            </>
          ) : null}

          {flowStep === "scores" && onSaveScore ? (
            <Toolbar>
              <Badge variant="destructive">{redTeamName}</Badge>
              <Input
                style={{ width: 64 }}
                type="number"
                min={0}
                value={redScore}
                onChange={(e) => setRedScore(e.target.value)}
              />
              <Text muted>—</Text>
              <Input
                style={{ width: 64 }}
                type="number"
                min={0}
                value={blueScore}
                onChange={(e) => setBlueScore(e.target.value)}
              />
              <Badge>{blueTeamName}</Badge>
              <Button size="sm" onClick={() => void onSaveScore(scoreRed, scoreBlue)}>
                {t("saveScore")}
              </Button>
            </Toolbar>
          ) : null}

          {flowStep === "scores" && onImportScores && onLockScores ? (
            <Toolbar>
              <Button
                size="sm"
                variant="secondary"
                disabled={!mpId}
                onClick={() => void onImportScores()}
              >
                {t("importScores")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void onLockScores()}>
                {t("lockScores")}
              </Button>
            </Toolbar>
          ) : null}

          {flowStep === "finish" && onCloseAdvance ? (
            <Toolbar>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(liveState).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1800)
                  })
                }}
              >
                <IconCopy size={14} />
                <span>{t("helperCopyState")}</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                <span>{copied ? t("copied") : t("copyResults")}</span>
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setCloseAdvanceOpen(true)}
              >
                {t("closeAndAdvance")}
              </Button>
            </Toolbar>
          ) : null}
        </Stack>
      </Panel.Body>

      {onCloseAdvance ? (
        <ConfirmActionDialog
          open={closeAdvanceOpen}
          title={t("closeAdvanceConfirmTitle")}
          body={t("closeAdvanceConfirmBody")}
          cancelLabel={t("cancel")}
          confirmLabel={t("closeAndAdvance")}
          busy={closeAdvanceBusy}
          onOpenChange={setCloseAdvanceOpen}
          onConfirm={async () => {
            setCloseAdvanceBusy(true)
            try {
              await onCloseAdvance()
              setCloseAdvanceOpen(false)
            } finally {
              setCloseAdvanceBusy(false)
            }
          }}
        />
      ) : null}

      <ConfirmActionDialog
        open={skipOpen}
        title={t("draftSkipConfirmTitle")}
        body={t("draftSkipConfirmBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("draftSkipTurn")}
        busy={skipBusy}
        onOpenChange={setSkipOpen}
        onConfirm={async () => {
          setSkipBusy(true)
          try {
            await onDraftStep("skip")
            setSkipOpen(false)
          } finally {
            setSkipBusy(false)
          }
        }}
      />
    </Panel>
  )
}
