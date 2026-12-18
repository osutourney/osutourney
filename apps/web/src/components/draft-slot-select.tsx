"use client"

import { availableMapSlots } from "@osutourney/contracts"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Text } from "@osutourney/ui"
import {
  activeDraftStep,
  isMapLocked,
  usedBeatmapIdsForDraftStep,
  type DraftEntry,
  type NodeDraft,
} from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function DraftSlotSelect({
  draft,
  maps,
  redLabel,
  blueLabel,
  busy,
  locked,
  onPick,
}: {
  draft: NodeDraft
  maps: PoolMap[]
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  onPick: (map: PoolMap) => void
}) {
  const { t } = useSiteI18n()
  const step = activeDraftStep(draft)
  const actionType =
    step?.type === "protect" || step?.type === "ban" || step?.type === "pick"
      ? step.type
      : undefined
  const mapStep = step && actionType ? step : undefined
  const tiebreakerStep = draft.phases.find((phase) => phase.type === "tiebreaker")
  const tiebreakerId = tiebreakerStep?.beatmap_id
  const poolBySlot = new Map(maps.map((m) => [m.slot.toUpperCase(), m.osuBeatmapId]))
  const usedBeatmapIds = actionType
    ? usedBeatmapIdsForDraftStep(draft, actionType)
    : [...draft.protects, ...draft.bans, ...draft.picks]
        .map((e: DraftEntry) => e.beatmap_id)
        .filter((id): id is number => id != null)

  const slots = availableMapSlots({
    poolSlots: maps.map((m) => m.slot),
    usedBeatmapIds,
    poolBySlot,
  }).filter((slot) => {
    const map = maps.find((m) => m.slot.toUpperCase() === slot.toUpperCase())
    if (!map) return false
    if (tiebreakerId === map.osuBeatmapId) return false
    if (isMapLocked(draft, map.osuBeatmapId, mapStep?.type)) return false
    return true
  })

  if (!mapStep || locked) return null

  return (
    <div className="draft-slot-select">
      <Text muted>
        {t("dashboard:competitionFlow.rundown.mapPrompt", {
          action: t(`dashboard:competitionFlow.rundown.step.${mapStep.type}`),
          team:
            mapStep.side === "red"
              ? redLabel
              : mapStep.side === "blue"
                ? blueLabel
                : "—",
        })}
      </Text>
      <Select
        disabled={busy || slots.length === 0}
        onValueChange={(value) => {
          const map = maps.find((m) => m.slot === value)
          if (map) onPick(map)
        }}
      >
        <SelectTrigger size="sm" aria-label={t("dashboard:referee.pickSlot")}>
          <SelectValue placeholder={t("dashboard:referee.pickSlot")} />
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
