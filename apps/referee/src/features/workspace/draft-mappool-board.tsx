import {
  activeDraftStep,
  isMapLocked,
  usedBeatmapIdsForDraftStep,
  type DraftSide,
  type NodeDraft,
} from '@osutourney/rules/node-draft';
import { availableMapSlots } from '@osutourney/rules/referee-helpers';
import { Badge, Button, SlotChip, Stack, Text, Toolbar } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"
import { DraftPickRundown } from "./draft-pick-rundown"

type DraftMappoolBoardProps = {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft
  beatmaps: RemoteBeatmap[]
  redLabel: string
  blueLabel: string
  busy?: boolean
  mapWinners?: Map<number, DraftSide>
  onPick: (bm: RemoteBeatmap) => void | Promise<void>
  onPlayWinner: (winner: DraftSide) => void
}

/** Dense available-map grid for the active protect/ban/pick + winner controls. */
export function DraftMappoolBoard({
  t,
  draft,
  beatmaps,
  redLabel,
  blueLabel,
  busy = false,
  mapWinners,
  onPick,
  onPlayWinner,
}: DraftMappoolBoardProps) {
  const step = activeDraftStep(draft)
  const actionType =
    step?.type === "protect" || step?.type === "ban" || step?.type === "pick"
      ? step.type
      : undefined
  const mapStep = step && actionType ? step : undefined
  const playStep =
    step && (step.type === "play" || step.type === "tiebreaker") ? step : undefined

  const usedIds = new Set(
    actionType ? usedBeatmapIdsForDraftStep(draft, actionType).map(String) : [],
  )
  const tiebreakerId = draft.phases.find((p) => p.type === "tiebreaker")?.beatmap_id
  const poolBySlot = new Map(
    beatmaps.map((bm) => [String(bm.slot ?? "").toUpperCase(), Number(beatmapOsuId(bm))]),
  )
  const availableSlots = new Set(
    availableMapSlots({
      poolSlots: beatmaps.map((bm) => String(bm.slot ?? "")).filter(Boolean),
      usedBeatmapIds: [...usedIds].map(Number).filter((n) => n > 0),
      poolBySlot,
    }),
  )

  const selectable = beatmaps.filter((bm) => {
    if (!mapStep) return false
    const slot = String(bm.slot ?? "")
    const osuId = Number(beatmapOsuId(bm))
    if (!slot || !availableSlots.has(slot)) return false
    if (usedIds.has(String(osuId))) return false
    if (tiebreakerId != null && Number(tiebreakerId) === osuId) return false
    if (isMapLocked(draft, osuId, mapStep.type)) return false
    return true
  })

  const team = mapStep?.side ? { red: redLabel, blue: blueLabel }[mapStep.side] : "—"
  const actionKeys = { protect: "actionProtect", ban: "actionBan", pick: "actionPick" } as const
  const actionKey = mapStep ? actionKeys[mapStep.type as keyof typeof actionKeys] : undefined
  const action = actionKey ? t(actionKey) : null

  return (
    <Stack spacing="tight" className="ref-draft-pool">
      {mapStep ? (
        <>
          <Text muted style={{ fontSize: "0.8125rem" }}>
            {action} · {team} — {t("draftQuickPick")}
          </Text>
          {selectable.length === 0 ? (
            <Text muted>{t("draftNoMaps")}</Text>
          ) : (
            <div className="ref-draft-pool__grid">
              {selectable.map((bm) => {
                const slot = String(bm.slot ?? "")
                const title = bm.title
                  ? `${bm.artist ? `${bm.artist} - ` : ""}${bm.title}`
                  : `Beatmap #${beatmapOsuId(bm)}`
                return (
                  <button
                    key={String(bm.id)}
                    type="button"
                    className="ref-draft-pool__card"
                    disabled={busy}
                    onClick={() => void onPick(bm)}
                  >
                    {slot ? <SlotChip slot={slot} /> : <Badge>MAP</Badge>}
                    <span className="ref-draft-pool__title">{title}</span>
                  </button>
                )
              })}
            </div>
          )}
        </>
      ) : null}

      {playStep ? (
        <Toolbar>
          <Text muted>{t("rundownPicks")}</Text>
          <Button size="sm" disabled={busy} onClick={() => onPlayWinner("red")}>
            {redLabel}
          </Button>
          <Button size="sm" disabled={busy} onClick={() => onPlayWinner("blue")}>
            {blueLabel}
          </Button>
        </Toolbar>
      ) : null}

      <DraftPickRundown
        t={t}
        draft={draft}
        redLabel={redLabel}
        blueLabel={blueLabel}
        busy={busy}
        mapWinners={mapWinners}
        onPlayWinner={onPlayWinner}
      />
    </Stack>
  )
}
