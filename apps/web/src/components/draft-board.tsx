"use client"

import { Button, Stack, Text, Toolbar } from "@osutourney/ui"
import type { ReactNode } from "react"
import { DraftPickRundown } from "@/components/draft-pick-rundown"
import { DraftSlotSelect } from "@/components/draft-slot-select"
import { EntitySelect } from "@/components/entity-select"
import { labelOf } from "@/components/resource-list"
import { type DraftSide, type NodeDraft } from "@/features/competition/node-utils"
import type { PoolMap } from "@/features/competition/pool-maps"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Protect / ban / pick board shared by the sync lobby rundown and the async series rundown.
 * Referee marks who starts the first protect/ban — that fixes the order (no auto-roll).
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
  onStartSide,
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
  onStartSide: (side: DraftSide) => void
  onUndo: () => void
  onPick: (map: PoolMap) => void
  /** Sync lobbies: mark map winners inline on picks. */
  onPlayWinner?: (winner: DraftSide) => void
  mapWinners?: Map<number, DraftSide>
  children?: ReactNode
}) {
  const { t } = useSiteI18n()
  const sideLabel = (side?: DraftSide) =>
    side === "red" ? redLabel : side === "blue" ? blueLabel : "—"
  const phasesReady = draft.phases.length > 0

  return (
    <Stack spacing="loose">
      <Toolbar>
        {!phasesReady && !locked ? (
          <>
            <Text muted>{t("dashboard:competitionFlow.rundown.whoStarts")}</Text>
            <Button size="sm" loading={busy} onClick={() => onStartSide("red")}>
              {t("dashboard:competitionFlow.rundown.firstProtectBan", { team: redLabel })}
            </Button>
            <Button size="sm" loading={busy} onClick={() => onStartSide("blue")}>
              {t("dashboard:competitionFlow.rundown.firstProtectBan", { team: blueLabel })}
            </Button>
          </>
        ) : null}
        {!locked ? (
          <Button size="sm" variant="ghost" loading={busy} onClick={onUndo}>
            {t("dashboard:competitionFlow.rundown.undo")}
          </Button>
        ) : null}
      </Toolbar>

      {phasesReady && draft.roll?.winner ? (
        <Text muted>
          {t("dashboard:competitionFlow.rundown.startedBy", {
            team: sideLabel(draft.roll.winner),
          })}
        </Text>
      ) : null}

      {phasesReady ? (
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
      ) : maps.length === 0 ? (
        <Text muted>{poolLoading ? "…" : t("dashboard:competitionFlow.rundown.emptyPool")}</Text>
      ) : (
        <DraftSlotSelect
          draft={draft}
          maps={maps}
          redLabel={redLabel}
          blueLabel={blueLabel}
          busy={busy}
          locked={locked}
          onPick={onPick}
        />
      )}

      {onPlayWinner ? (
        <DraftPickRundown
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