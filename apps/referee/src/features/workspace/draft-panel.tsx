import { gamemodeIndex } from "@osutourney/rules/beatmap-stats"
import { draftChoiceBlock, draftLog } from "@osutourney/rules/draft-log"
import {
  canChooseAfterRoll,
  needsRollChoice,
  type DraftSide,
  type NodeDraft,
  type RollChoice,
} from "@osutourney/rules/node-draft"
import { mpMapBlock } from "@osutourney/rules/referee-helpers"
import { Button, DraftSetup, DraftView, Toolbar, type DraftEditChange, type DraftTeams } from "@osutourney/ui"
import { IconMap } from "@tabler/icons-react"
import { useEffect, useState, type ReactNode } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"
import { ConfirmActionDialog } from "./confirm-action-dialog"
import { blockText, draftSetupLabels, draftViewLabels } from "./draft-labels"
import type { MapChoice } from "./mappool-panel"

export type DraftPanelProps = {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft | null
  beatmaps: RemoteBeatmap[]
  teams: DraftTeams
  busy?: boolean
  mapWinners?: Map<number, DraftSide>
  /** From match rules: labels the choice before a draft exists. */
  protectsPerTeam?: number
  /** Edition/round rollOutcome: gates the manual choice prompt. */
  rollOutcome?: string | null
  /** Countdown and start controls of the lobby. */
  clock: ReactNode
  /** The mappool cards, which are also where maps are chosen. */
  mappool: (choice: MapChoice | undefined) => ReactNode
  stepSeconds: number
  ircChannel: string | null
  onSendCommand: (channel: string, command: string) => Promise<void>
  onStartWithSide: (side: DraftSide) => Promise<void>
  onChoice: (choice: RollChoice) => Promise<void>
  onStep: (action: "undo" | "skip") => Promise<void>
  onMap: (action: "protect" | "ban" | "pick", side: DraftSide, beatmap: RemoteBeatmap) => Promise<void>
  onPlay: (winner: DraftSide) => void
  onEdit: (change: DraftEditChange) => Promise<void>
}

const ACTION_KEYS = { protect: "actionProtect", ban: "actionBan", pick: "actionPick" } as const

const titleOf = (bm: RemoteBeatmap) =>
  bm.title ? `${bm.artist ? `${bm.artist} - ` : ""}${bm.title}` : `Beatmap #${beatmapOsuId(bm)}`

/** The draft step: what is asked for now, the mappool to choose from and the log. */
export function DraftPanel({
  t,
  draft,
  beatmaps,
  teams,
  busy = false,
  mapWinners,
  protectsPerTeam = 1,
  rollOutcome,
  clock,
  mappool,
  stepSeconds,
  ircChannel,
  onSendCommand,
  onStartWithSide,
  onChoice,
  onStep,
  onMap,
  onPlay,
  onEdit,
}: DraftPanelProps) {
  const [starter, setStarter] = useState<DraftSide>()
  const [skipOpen, setSkipOpen] = useState(false)
  const [skipBusy, setSkipBusy] = useState(false)
  const log = draft ? draftLog(draft, mapWinners) : undefined
  const now = log?.now
  const needsSide = now?.kind === "map" && !now.side
  useEffect(() => {
    if (!needsSide) setStarter(undefined)
  }, [needsSide])

  const mapsReady = Boolean(draft?.roll) && !needsRollChoice(draft, rollOutcome)
  const setup = (
    <DraftSetup
      teams={teams}
      labels={draftSetupLabels(t, Number(draft?.rules.protectsPerTeam ?? protectsPerTeam) > 0)}
      rollWinner={draft?.roll?.winner}
      choice={draft?.choice}
      choosing={needsRollChoice(draft, rollOutcome) || (canChooseAfterRoll(draft) && Boolean(draft?.choice))}
      busy={busy}
      onRollWinner={(side) => void onStartWithSide(side)}
      onChoice={(value) => void onChoice(value)}
    />
  )

  if (!draft || !log || !now || !mapsReady) {
    return (
      <>
        {setup}
        {clock}
        {mappool(undefined)}
      </>
    )
  }

  const mapOf = (beatmapId: number) => beatmaps.find((bm) => Number(beatmapOsuId(bm)) === beatmapId)
  const side = now.kind === "map" ? now.side ?? starter : undefined
  const choice: MapChoice | undefined =
    now.kind === "map" && side
      ? {
          label: t(ACTION_KEYS[now.action]),
          side,
          team: teams[side],
          busy,
          allows: (bm) =>
            !draftChoiceBlock(draft, { type: now.action, beatmap_id: Number(beatmapOsuId(bm)), slot: bm.slot }),
          choose: (bm) => onMap(now.action, side, bm),
        }
      : undefined
  const waiting = now.kind === "result" && now.beatmap_id !== undefined ? mapOf(now.beatmap_id) : undefined

  async function load(bm: RemoteBeatmap) {
    if (!ircChannel) return
    const lines = mpMapBlock({
      beatmapId: beatmapOsuId(bm),
      slot: bm.slot,
      timerSeconds: stepSeconds,
      mode: gamemodeIndex(bm.gamemode),
    }).split("\n")
    for (const line of lines) await onSendCommand(ircChannel, line)
  }

  const actions = (
    <>
      {clock}
      <Toolbar>
        {waiting ? (
          <Button size="sm" variant="secondary" disabled={!ircChannel} onClick={() => load(waiting)}>
            <IconMap size={14} aria-hidden />
            <span>
              {t("actionLoadMp")} {waiting.slot}
            </span>
          </Button>
        ) : null}
        <Button size="sm" variant="outline" disabled={busy || now.kind !== "map"} onClick={() => setSkipOpen(true)}>
          {t("draftSkipTurn")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onStep("undo")}>
          {t("draftUndo")}
        </Button>
      </Toolbar>
    </>
  )

  return (
    <>
      {setup}
      <DraftView
        log={log}
        score={draft.score}
        teams={teams}
        labels={draftViewLabels(t)}
        mapTitle={(id) => {
          const bm = mapOf(id)
          return bm ? titleOf(bm) : undefined
        }}
        busy={busy}
        starter={starter}
        onStarter={setStarter}
        onWinner={onPlay}
        winnerEditable={draft.mode !== "auto"}
        editOptions={(type, index) =>
          beatmaps.map((bm) => {
            const beatmapId = Number(beatmapOsuId(bm))
            return {
              beatmap_id: beatmapId,
              slot: String(bm.slot ?? ""),
              title: titleOf(bm),
              blocked: blockText(t, draftChoiceBlock(draft, { type, beatmap_id: beatmapId, slot: bm.slot }, index)),
            }
          })
        }
        onEdit={onEdit}
        actions={actions}
      >
        {mappool(choice)}
      </DraftView>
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
            await onStep("skip")
            setSkipOpen(false)
          } finally {
            setSkipBusy(false)
          }
        }}
      />
    </>
  )
}
