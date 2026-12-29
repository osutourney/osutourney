"use client"

import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { modsForSlot, mpMapBlock, mpCommands } from '@osutourney/contracts/referee-helpers';
import { Panel, SlotChip, Text } from "@osutourney/ui"
import { CopyActionButton } from "@/components/copy-action-button"
import { buildDraftUsage } from "@/features/competition/draft-ui-helpers"
import type { NodeDraft } from "@/features/competition/node-utils"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"

/** Compact pool reference next to the draft board: state per map + copy commands. */
export function DraftMappoolStatus({
  beatmaps,
  draft,
  slotColors,
  poolLoading,
  timerSec,
  redLabel,
  blueLabel,
}: {
  beatmaps: Record<string, unknown>[]
  draft: NodeDraft | null
  slotColors: Record<string, string>
  poolLoading: boolean
  timerSec: number
  redLabel: string
  blueLabel: string
  lng?: string
}) {
  const { t } = useSiteI18n()
  const usage = buildDraftUsage(draft)

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.mappoolCopyTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        {beatmaps.length === 0 ? (
          <Text muted>
            {poolLoading ? "…" : t("dashboard:competitionFlow.rundown.emptyPool")}
          </Text>
        ) : (
          <ul className="draft-pool-list">
            {beatmaps.map((beatmap) => {
              const slot = String(beatmap.slot ?? "")
              const osuId = Number(beatmap.osuBeatmapId ?? beatmap.osu_beatmap_id ?? 0)
              const meta = asRecord(beatmap.metadata) ?? {}
              const title = String(beatmap.title ?? meta.title ?? osuId ?? "")
              const diff = String(beatmap.difficulty ?? beatmap.version ?? "")
              const used = usage.get(osuId)
              const mods = modsForSlot(slot)
              const modsCmd =
                mods === "freemod" ? "!mp mods Freemod" : mpCommands.mods(mods)
              return (
                <li
                  key={String(beatmap.id ?? `${slot}-${osuId}`)}
                  className={`draft-pool-list__row${used ? ` is-${used.kind}` : ""}`}
                >
                  <SlotChip slot={slot} colors={slotColors} />
                  <div className="draft-pool-list__info">
                    <span className="draft-pool-list__title">{title}</span>
                    {diff ? <span className="draft-pool-list__diff">[{diff}]</span> : null}
                    {used ? (
                      <Text muted className="draft-pool-list__status">
                        {t(`dashboard:competitionFlow.rundown.step.${used.kind}`)} ·{" "}
                        {used.side === "red" ? redLabel : blueLabel}
                      </Text>
                    ) : null}
                  </div>
                  <div className="draft-pool-list__actions">
                    <CopyActionButton
                      size="xs"
                      variant="ghost"
                      text={
                        osuId > 0
                          ? mpMapBlock({
                              beatmapId: osuId,
                              slot,
                              timerSeconds: timerSec,
                              mode: gamemodeIndex(beatmap.gamemode),
                            })
                          : ""
                      }
                      label={t("dashboard:referee.actionLoad")}
                      title={t("dashboard:referee.nextMap", { slot })}
                    />
                    <CopyActionButton
                      size="xs"
                      variant="ghost"
                      text={modsCmd}
                      label={t("dashboard:referee.actionMods")}
                      title={t("dashboard:referee.actionMods")}
                    />
                    <CopyActionButton
                      size="xs"
                      variant="ghost"
                      text={osuId > 0 ? String(osuId) : ""}
                      label={t("dashboard:mappools.copyId")}
                      title={t("dashboard:mappools.copyId")}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Panel.Body>
    </Panel>
  )
}
