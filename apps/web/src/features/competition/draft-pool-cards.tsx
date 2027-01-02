"use client"

import { gamemodeIndex } from "@osutourney/rules/beatmap-stats"
import { modsForSlot, mpCommands, mpMapBlock } from "@osutourney/rules/referee-helpers"
import { MapPoolGrid, TeamButton, type DraftTeams, type MapPoolCard } from "@osutourney/ui"
import { CopyActionButton } from "@/components/copy-action-button"
import type { DraftSide, NodeDraft } from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const STATES = [
  ["picks", "pick"],
  ["bans", "ban"],
  ["protects", "protect"],
] as const

/** The mappool of a draft: state per map, copy commands and, on a map step, the choice. */
export function DraftPoolCards({
  maps,
  draft,
  teams,
  slotColors,
  timerSec,
  choice,
}: {
  maps: PoolMap[]
  draft: NodeDraft | null
  teams: DraftTeams
  slotColors?: Record<string, string> | null
  timerSec: number
  choice?: {
    action: "protect" | "ban" | "pick"
    side: DraftSide
    busy: boolean
    allows: (map: PoolMap) => boolean
    choose: (map: PoolMap) => void
  }
}) {
  const { t } = useSiteI18n()

  function stateOf(beatmapId: number): MapPoolCard["state"] {
    for (const [list, kind] of STATES) {
      const entry = draft?.[list].find((row) => row.beatmap_id === beatmapId)
      if (!entry) continue
      const label = t(`dashboard:competitionFlow.rundown.step.${kind}`)
      return { kind, label, side: entry.side, team: teams[entry.side] }
    }
    return undefined
  }

  const cards: MapPoolCard[] = maps.map((map) => {
    const mods = modsForSlot(map.slot)
    const copy = (text: string, label: string, title: string) => (
      <CopyActionButton size="sm" variant="ghost" text={text} label={label} title={title} />
    )
    return {
      key: map.key,
      slot: map.slot,
      mods: mods === "freemod" ? ["FM"] : [...mods],
      title: map.title,
      difficulty: map.difficulty,
      cover: map.cover,
      state: stateOf(map.osuBeatmapId),
      actions: (
        <>
          {choice?.allows(map) ? (
            <TeamButton
              side={choice.side}
              team={teams[choice.side]}
              label={t(`dashboard:competitionFlow.rundown.step.${choice.action}`)}
              disabled={choice.busy}
              onClick={() => choice.choose(map)}
            />
          ) : null}
          {copy(
            mpMapBlock({
              beatmapId: map.osuBeatmapId,
              slot: map.slot,
              timerSeconds: timerSec,
              mode: gamemodeIndex(map.gamemode),
            }),
            t("dashboard:referee.actionLoad"),
            t("dashboard:referee.nextMap", { slot: map.slot }),
          )}
          {copy(
            mods === "freemod" ? "!mp mods Freemod" : mpCommands.mods(mods),
            t("dashboard:referee.actionMods"),
            t("dashboard:referee.actionMods"),
          )}
          {copy(String(map.osuBeatmapId), t("dashboard:mappools.copyId"), t("dashboard:mappools.copyId"))}
        </>
      ),
    }
  })

  return <MapPoolGrid maps={cards} slotColors={slotColors} />
}
