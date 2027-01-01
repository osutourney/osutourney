"use client"

import { availableMapSlots } from '@osutourney/rules/referee-helpers';
import { SlotChip, Text } from "@osutourney/ui"
import {
  activeDraftStep,
  isMapLocked,
  usedBeatmapIdsForDraftStep,
  type DraftEntry,
  type NodeDraft,
} from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { draftSideValue } from "@/features/competition/draft-ui-helpers"

/** Clickable grid of the maps still available for the active protect / ban / pick step. */
export function DraftSlotSelect({
  draft,
  maps,
  redLabel,
  blueLabel,
  busy,
  locked,
  slotColors,
  onPick,
}: {
  draft: NodeDraft
  maps: PoolMap[]
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  slotColors?: Record<string, string> | null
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
  })
    .map((slot) => maps.find((m) => m.slot.toUpperCase() === slot.toUpperCase()))
    .filter((map): map is PoolMap => {
      if (!map) return false
      if (tiebreakerId === map.osuBeatmapId) return false
      return !isMapLocked(draft, map.osuBeatmapId, mapStep?.type)
    })

  if (!mapStep || locked) return null

  const team = draftSideValue(mapStep.side, redLabel, blueLabel, "—")

  return (
    <div className="draft-slot-select">
      <Text className="draft-slot-select__prompt">
        {t("dashboard:competitionFlow.rundown.mapPrompt", {
          action: t(`dashboard:competitionFlow.rundown.step.${mapStep.type}`),
          team,
        })}
      </Text>
      {slots.length === 0 ? (
        <Text muted>{t("dashboard:competitionFlow.rundown.emptyPool")}</Text>
      ) : (
        <div className="draft-slot-select__grid">
          {slots.map((map) => (
            <button
              key={map.key}
              type="button"
              className="draft-slot-select__option"
              disabled={busy}
              onClick={() => onPick(map)}
            >
              <SlotChip slot={map.slot} colors={slotColors} />
              <span className="draft-slot-select__title">{map.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
