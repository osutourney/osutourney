import {
  activeDraftStep,
  availableMapSlots,
  isMapLocked,
  usedBeatmapIdsForDraftStep,
  type NodeDraft,
} from "@osutourney/contracts"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"

type PoolRow = { slot: string; osuBeatmapId: number; beatmap: RemoteBeatmap }

export function DraftSlotSelect({
  t,
  draft,
  beatmaps,
  redLabel,
  blueLabel,
  busy,
  locked,
  onPick,
}: {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft
  beatmaps: RemoteBeatmap[]
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  onPick: (bm: RemoteBeatmap) => void
}) {
  const step = activeDraftStep(draft)
  const actionType =
    step?.type === "protect" || step?.type === "ban" || step?.type === "pick"
      ? step.type
      : undefined
  const mapStep = step && actionType ? step : undefined
  const maps: PoolRow[] = beatmaps.map((bm) => ({
    slot: String(bm.slot ?? ""),
    osuBeatmapId: Number(beatmapOsuId(bm)),
    beatmap: bm,
  }))
  const usedIds = new Set(
    actionType ? usedBeatmapIdsForDraftStep(draft, actionType).map(String) : [],
  )
  const tiebreakerStep = draft.phases.find((phase) => phase.type === "tiebreaker")
  const tiebreakerId = tiebreakerStep?.beatmap_id
  const poolBySlot = new Map(maps.map((m) => [m.slot.toUpperCase(), m.osuBeatmapId]))

  const slots = availableMapSlots({
    poolSlots: maps.map((m) => m.slot),
    usedBeatmapIds: [...usedIds].map(Number).filter((n) => n > 0),
    poolBySlot,
  }).filter((slot) => {
    const row = maps.find((m) => m.slot.toUpperCase() === slot.toUpperCase())
    if (!row) return false
    if (usedIds.has(String(row.osuBeatmapId))) return false
    if (tiebreakerId === row.osuBeatmapId) return false
    if (isMapLocked(draft, row.osuBeatmapId, mapStep?.type)) return false
    return true
  })

  if (!mapStep || locked) return null

  const team =
    mapStep.side === "red" ? redLabel : mapStep.side === "blue" ? blueLabel : "—"
  const action =
    mapStep.type === "protect"
      ? t("actionProtect")
      : mapStep.type === "ban"
        ? t("actionBan")
        : t("actionPick")

  return (
    <div className="ref-draft-slot">
      <Text muted>
        {action} · {team}
      </Text>
      <Select
        disabled={busy || slots.length === 0}
        onValueChange={(value) => {
          const row = maps.find((m) => m.slot === value)
          if (row) onPick(row.beatmap)
        }}
      >
        <SelectTrigger size="sm" aria-label={t("pickSlot")}>
          <SelectValue placeholder={t("pickSlot")} />
        </SelectTrigger>
        <SelectContent>
          {slots.map((slot) => (
            <SelectItem key={slot} value={slot}>
              {slot}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
