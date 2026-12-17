"use client"

import { modsForSlot, mpMapBlock, mpCommands } from "@osutourney/contracts"
import { Panel, Text } from "@osutourney/ui"
import type { NodeDraft } from "@/features/competition/node-utils"
import { BeatmapCard } from "@/features/mappool/beatmap-card"
import { buildDraftUsage } from "@/features/competition/draft-ui-helpers"
import { CopyActionButton } from "@/components/copy-action-button"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function DraftMappoolStatus({
  beatmaps,
  draft,
  slotColors,
  poolLoading,
  timerSec,
  redLabel,
  blueLabel,
  lng,
}: {
  beatmaps: Record<string, unknown>[]
  draft: NodeDraft | null
  slotColors: Record<string, string>
  poolLoading: boolean
  timerSec: number
  redLabel: string
  blueLabel: string
  lng: string
}) {
  const { t } = useSiteI18n()
  const usage = buildDraftUsage(draft)

  const usageLabel = (osuId: number) => {
    const u = usage.get(osuId)
    if (!u) return null
    const team = u.side === "red" ? redLabel : blueLabel
    return `${t(`dashboard:competitionFlow.rundown.step.${u.kind}`)} · ${team}`
  }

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
          <div className="beatmap-card-list referee-mappool-list">
            {beatmaps.map((beatmap) => {
              const slot = String(beatmap.slot ?? "")
              const osuId = Number(beatmap.osuBeatmapId ?? beatmap.osu_beatmap_id ?? 0)
              const mods = modsForSlot(slot)
              const modsCmd =
                mods === "freemod" ? "!mp mods Freemod" : mpCommands.mods(mods)
              const label = usageLabel(osuId)
              return (
                <BeatmapCard
                  key={String(beatmap.id ?? `${slot}-${osuId}`)}
                  beatmap={beatmap}
                  slotColors={slotColors}
                  variant="dashboard"
                  actions={["preview", "osu"]}
                  lng={lng}
                  extraActions={
                    <>
                      {label ? (
                        <Text muted className="referee-mappool-list__status">
                          {label}
                        </Text>
                      ) : null}
                      <CopyActionButton
                        text={osuId > 0 ? mpCommands.map(osuId) : ""}
                        label={t("dashboard:referee.actionMap")}
                        title={t("dashboard:referee.actionMap")}
                        variant="ghost"
                      />
                      <CopyActionButton
                        text={osuId > 0 ? String(osuId) : ""}
                        label={t("dashboard:mappools.copyId")}
                        title={t("dashboard:mappools.copyId")}
                        variant="ghost"
                      />
                      <CopyActionButton
                        text={modsCmd}
                        label={t("dashboard:referee.actionMods")}
                        title={t("dashboard:referee.actionMods")}
                        variant="ghost"
                      />
                      <CopyActionButton
                        text={
                          osuId > 0
                            ? mpMapBlock({
                                beatmapId: osuId,
                                slot,
                                timerSeconds: timerSec,
                              })
                            : ""
                        }
                        label={t("dashboard:referee.actionLoad")}
                        title={t("dashboard:referee.nextMap", { slot })}
                        variant="ghost"
                      />
                    </>
                  }
                />
              )
            })}
          </div>
        )}
      </Panel.Body>
    </Panel>
  )
}