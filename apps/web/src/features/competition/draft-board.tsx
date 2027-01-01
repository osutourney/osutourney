"use client"

import { Button, Stack, Text, Toolbar } from "@osutourney/ui"
import type { ReactNode } from "react"
import { DraftPickRundown } from "@/features/competition/draft-pick-rundown"
import { DraftSlotSelect } from "@/features/competition/draft-slot-select"
import { EntitySelect } from "@/components/entity-select"
import { labelOf } from "@/components/resource-list"
import {
  canChooseAfterRoll,
  needsRollChoice,
  type DraftSide,
  type NodeDraft,
  type RollChoice,
} from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { draftSideValue } from "@/features/competition/draft-ui-helpers"

/**
 * Protect / ban / pick board shared by the sync lobby rundown and the async series rundown.
 * Referee marks the roll winner, then (when needed) first pick vs first ban/protect.
 * Play steps differ per mode and come in as `children` or `onPlayWinner`.
 */
export function DraftBoard({
  draft,
  maps,
  poolId,
  poolLoading,
  poolRows,
  onPoolChange,
  redLabel,
  blueLabel,
  busy,
  locked = false,
  rollOutcome,
  slotColors,
  onStartSide,
  onChoice,
  onUndo,
  onPick,
  onPlayWinner,
  mapWinners,
  children,
}: {
  draft: NodeDraft
  maps: PoolMap[]
  poolId: string
  poolLoading: boolean
  poolRows: Record<string, unknown>[]
  onPoolChange: (poolId: string) => void
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  /** Edition/round `rollOutcome` — gates the manual choice prompt. */
  rollOutcome?: string | null
  slotColors?: Record<string, string> | null
  onStartSide: (side: DraftSide) => void
  onChoice: (choice: RollChoice) => void
  onUndo: () => void
  onPick: (map: PoolMap) => void
  /** Sync lobbies: mark map winners inline on picks. */
  onPlayWinner?: (winner: DraftSide) => void
  mapWinners?: Map<number, DraftSide>
  children?: ReactNode
}) {
  const { t } = useSiteI18n()
  const sideLabel = (side?: DraftSide) => draftSideValue(side, redLabel, blueLabel, "—")
  const hasRoll = Boolean(draft.roll)
  const waitingChoice = needsRollChoice(draft, rollOutcome)
  const canRemapChoice = canChooseAfterRoll(draft) && Boolean(draft.choice)
  const mapsReady = hasRoll && !waitingChoice
  const hasProtects = Number(draft.rules.protectsPerTeam ?? 0) > 0
  const firstBanLabel = hasProtects
    ? t("dashboard:competitionFlow.rundown.choice.first_protect_ban")
    : t("dashboard:competitionFlow.rundown.choice.first_ban")

  return (
    <Stack spacing="loose">
      <Toolbar>
        {!hasRoll && !locked ? (
          <>
            <Text muted>{t("dashboard:competitionFlow.rundown.whoStarts")}</Text>
            <Button size="sm" loading={busy} onClick={() => onStartSide("red")}>
              {t("dashboard:competitionFlow.rundown.rollWinner", { team: redLabel })}
            </Button>
            <Button size="sm" loading={busy} onClick={() => onStartSide("blue")}>
              {t("dashboard:competitionFlow.rundown.rollWinner", { team: blueLabel })}
            </Button>
          </>
        ) : null}
        {!locked ? (
          <Button size="sm" variant="ghost" loading={busy} onClick={onUndo}>
            {t("dashboard:competitionFlow.rundown.undo")}
          </Button>
        ) : null}
      </Toolbar>

      {draft.roll?.winner ? (
        <Text muted>
          {t("dashboard:competitionFlow.rundown.rollResult", {
            team: sideLabel(draft.roll.winner),
            red: draft.roll.red,
            blue: draft.roll.blue,
          })}
        </Text>
      ) : null}

      {(waitingChoice || canRemapChoice) && !locked && draft.roll?.winner ? (
        <Stack spacing="tight">
          <Text muted>
            {t("dashboard:competitionFlow.rundown.choosePrompt", {
              team: sideLabel(draft.roll.winner),
            })}
          </Text>
          <Toolbar>
            <Button
              size="sm"
              variant={draft.choice === "first_pick" ? "secondary" : "outline"}
              loading={busy}
              onClick={() => onChoice("first_pick")}
            >
              {t("dashboard:competitionFlow.rundown.choice.first_pick")}
            </Button>
            <Button
              size="sm"
              variant={draft.choice === "first_protect_ban" ? "secondary" : "outline"}
              loading={busy}
              onClick={() => onChoice("first_protect_ban")}
            >
              {firstBanLabel}
            </Button>
          </Toolbar>
        </Stack>
      ) : null}

      {mapsReady ? (
        <div className="node-rundown__steps">
          {draft.phases.map((phase) => (
            <span
              key={phase.index}
              className={[
                "node-rundown__step",
                phase.side ? `node-rundown__step--${phase.side}` : "",
                phase.status === "active" ? "is-active" : "",
                phase.status === "done" ? "is-done" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {t(`dashboard:competitionFlow.rundown.step.${phase.type}`)}
              {phase.side ? ` · ${sideLabel(phase.side)}` : ""}
            </span>
          ))}
        </div>
      ) : null}

      {children}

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
      {poolId && maps.length > 0 && mapsReady ? (
        <DraftSlotSelect
          draft={draft}
          maps={maps}
          redLabel={redLabel}
          blueLabel={blueLabel}
          busy={busy}
          locked={locked}
          slotColors={slotColors}
          onPick={onPick}
        />
      ) : null}

      {onPlayWinner && mapsReady ? (
        <DraftPickRundown
          slotColors={slotColors}
          draft={draft}
          redLabel={redLabel}
          blueLabel={blueLabel}
          busy={busy}
          locked={locked}
          mapWinners={mapWinners}
          onPlayWinner={onPlayWinner}
        />
      ) : null}
    </Stack>
  )
}
