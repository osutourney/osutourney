"use client"

import { draftChoiceBlock, draftLog } from "@osutourney/rules/draft-log"
import {
  Button,
  DraftSetup,
  DraftView,
  Stack,
  Text,
  Toolbar,
  type DraftEditChange,
  type DraftTeams,
} from "@osutourney/ui"
import { useEffect, useState, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { labelOf } from "@/components/resource-list"
import { blockText, draftSetupLabels, draftViewLabels } from "@/features/competition/draft-labels"
import { DraftPoolCards } from "@/features/competition/draft-pool-cards"
import {
  canChooseAfterRoll,
  needsRollChoice,
  type DraftSide,
  type NodeDraft,
  type RollChoice,
} from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * The draft view of the web, shared by the sync lobby sheet and the async series rundown: roll and
 * choice, what is asked for now, the mappool to choose from and the editable log.
 */
export function DraftBoard({
  draft,
  maps,
  poolId,
  poolLoading,
  poolRows,
  onPoolChange,
  teams,
  busy,
  locked = false,
  rollOutcome,
  slotColors,
  timerSec,
  mapWinners,
  onStartSide,
  onChoice,
  onUndo,
  onPick,
  onPlayWinner,
  onEdit,
  actions,
  children,
}: {
  draft: NodeDraft
  maps: PoolMap[]
  poolId: string
  poolLoading: boolean
  poolRows: Record<string, unknown>[]
  onPoolChange: (poolId: string) => void
  teams: DraftTeams
  busy: boolean
  locked?: boolean
  /** Edition/round `rollOutcome`: gates the manual choice prompt. */
  rollOutcome?: string | null
  slotColors?: Record<string, string> | null
  timerSec: number
  mapWinners?: Map<number, DraftSide>
  onStartSide: (side: DraftSide) => void
  onChoice: (choice: RollChoice) => void
  onUndo: () => void
  onPick: (map: PoolMap, side: DraftSide) => void
  /** Sync lobbies: record who won the map just played. Series confirm winners elsewhere. */
  onPlayWinner?: (winner: DraftSide) => void
  onEdit: (change: DraftEditChange) => Promise<unknown>
  /** Extra controls beside what is asked for (clock, copy). */
  actions?: ReactNode
  children?: ReactNode
}) {
  const { t } = useSiteI18n()
  const [starter, setStarter] = useState<DraftSide>()
  const log = draftLog(draft, mapWinners)
  const now = log.now
  const needsSide = now.kind === "map" && !now.side
  useEffect(() => {
    if (!needsSide) setStarter(undefined)
  }, [needsSide])

  const mapsReady = Boolean(draft.roll) && !needsRollChoice(draft, rollOutcome)
  const side = now.kind === "map" ? now.side ?? starter : undefined
  const choice =
    now.kind === "map" && side && mapsReady && !locked
      ? {
          action: now.action,
          side,
          busy,
          allows: (map: PoolMap) =>
            !draftChoiceBlock(draft, { type: now.action, beatmap_id: map.osuBeatmapId, slot: map.slot }),
          choose: (map: PoolMap) => onPick(map, side),
        }
      : undefined
  const pool = (
    <DraftPoolCards
      maps={maps}
      draft={draft}
      teams={teams}
      slotColors={slotColors}
      timerSec={timerSec}
      choice={choice}
    />
  )
  const titles = new Map(maps.map((map) => [map.osuBeatmapId, map.title]))

  return (
    <Stack spacing="loose">
      {!locked ? (
        <DraftSetup
          teams={teams}
          labels={draftSetupLabels(t, Number(draft.rules.protectsPerTeam ?? 0) > 0)}
          rollWinner={draft.roll?.winner}
          choice={draft.choice}
          choosing={needsRollChoice(draft, rollOutcome) || (canChooseAfterRoll(draft) && Boolean(draft.choice))}
          busy={busy}
          onRollWinner={onStartSide}
          onChoice={onChoice}
        />
      ) : null}

      {!poolId ? (
        <Stack spacing="tight">
          <Text muted>{t("dashboard:competitionFlow.rundown.noPool")}</Text>
          <EntitySelect
            value={null}
            onValueChange={(next) => onPoolChange(next ?? "")}
            placeholder={t("dashboard:competitionFlow.rundown.pickPool")}
            options={poolRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
          />
        </Stack>
      ) : null}
      {poolId && maps.length === 0 ? (
        <Text muted>{poolLoading ? "…" : t("dashboard:competitionFlow.rundown.emptyPool")}</Text>
      ) : null}

      {mapsReady ? (
        <DraftView
          log={log}
          score={draft.score}
          teams={teams}
          labels={draftViewLabels(t)}
          mapTitle={(id) => titles.get(id)}
          slotColors={slotColors}
          locked={locked}
          busy={busy}
          starter={starter}
          onStarter={setStarter}
          onWinner={onPlayWinner}
          winnerEditable={Boolean(onPlayWinner) && draft.mode !== "auto"}
          editOptions={(type, index) =>
            maps.map((map) => {
              const action = { type, beatmap_id: map.osuBeatmapId, slot: map.slot }
              return {
                beatmap_id: map.osuBeatmapId,
                slot: map.slot,
                title: map.title,
                blocked: blockText(t, draftChoiceBlock(draft, action, index)),
              }
            })
          }
          onEdit={locked ? undefined : onEdit}
          actions={
            <>
              {actions}
              {!locked ? (
                <Toolbar>
                  <Button size="sm" variant="ghost" loading={busy} onClick={onUndo}>
                    {t("dashboard:competitionFlow.rundown.undo")}
                  </Button>
                </Toolbar>
              ) : null}
            </>
          }
        >
          {pool}
        </DraftView>
      ) : (
        pool
      )}
      {children}
    </Stack>
  )
}
