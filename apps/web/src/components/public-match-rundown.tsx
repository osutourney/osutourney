"use client"

import { Badge, Panel, Stack, Text } from "@osutourney/ui"
import { readNodeDraft, type DraftEntry, type DraftSide } from "@/features/competition/node-utils"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useMemo } from "react"

function playPhasesForPicks(draft: ReturnType<typeof readNodeDraft>) {
  if (!draft) return []
  return draft.phases.filter((p) => p.type === "play" || p.type === "tiebreaker")
}

export function PublicMatchRundown({
  draftRaw,
  homeLabel,
  awayLabel,
  homeId,
  awayId,
  mapScores,
}: {
  draftRaw: unknown
  homeLabel: string
  awayLabel: string
  homeId?: string
  awayId?: string
  mapScores?: unknown[] | null
}) {
  const { t } = useSiteI18n()
  const draft = readNodeDraft(
    draftRaw && typeof draftRaw === "object" && Array.isArray((draftRaw as { phases?: unknown }).phases)
      ? { draft: draftRaw }
      : draftRaw,
  )
  const mapWinners = useMemo(() => {
    const winners = new Map<number, DraftSide>()
    const rows = Array.isArray(mapScores) ? mapScores : []
    for (const row of rows) {
      if (!row || typeof row !== "object") continue
      const rec = row as Record<string, unknown>
      const bmId = Number(rec.beatmap_id ?? rec.beatmapId ?? 0)
      const winnerTeam = String(rec.winner_team_id ?? rec.winnerTeamId ?? "")
      if (!bmId || !winnerTeam) continue
      if (homeId && winnerTeam === homeId) winners.set(bmId, "red")
      if (awayId && winnerTeam === awayId) winners.set(bmId, "blue")
    }
    return winners
  }, [mapScores, homeId, awayId])
  const mapCovers = useMemo(() => {
    const covers = new Map<number, string>()
    const rows = Array.isArray(mapScores) ? mapScores : []
    for (const row of rows) {
      if (!row || typeof row !== "object") continue
      const rec = row as Record<string, unknown>
      const meta = rec.metadata && typeof rec.metadata === "object" ? (rec.metadata as Record<string, unknown>) : {}
      const bmId = Number(rec.beatmap_id ?? rec.beatmapId ?? rec.osuBeatmapId ?? 0)
      const cover = String(rec.coverUrl ?? rec.cover_url ?? rec.cover ?? meta.coverUrl ?? meta.cover_url ?? "").trim()
      if (bmId && cover) covers.set(bmId, cover)
    }
    return covers
  }, [mapScores])

  if (!draft || draft.phases.length === 0) {
    return null
  }
  const sideName = (side: DraftSide) => (side === "red" ? homeLabel : awayLabel)
  const line = (entries: DraftEntry[]) =>
    entries.length === 0 ? (
      <Text muted>—</Text>
    ) : (
      <Text>
        {entries
          .map((e) => {
            const slot = e.slot ?? String(e.beatmap_id ?? "?")
            return `${slot} (${sideName(e.side)})`
          })
          .join(" · ")}
      </Text>
    )

  const plays = playPhasesForPicks(draft)

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.results.rundown")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          <div>
            <Badge variant="outline">{t("dashboard:referee.results.protects")}</Badge>
            {line(draft.protects)}
          </div>
          <div>
            <Badge variant="outline">{t("dashboard:referee.results.bans")}</Badge>
            {line(draft.bans)}
          </div>
          <div>
            <Badge variant="outline">{t("dashboard:competitionFlow.rundown.step.pick")}</Badge>
            {draft.picks.length === 0 ? (
              <Text muted>—</Text>
            ) : (
              <Stack spacing="tight" className="public-pick-rundown">
                {draft.picks.map((pick, index) => {
                  const slot = pick.slot ?? String(pick.beatmap_id ?? "?")
                  const play = plays[index]
                  const bmId = pick.beatmap_id
                  const winner =
                    bmId != null && mapWinners.get(bmId)
                      ? mapWinners.get(bmId)
                      : play?.status === "done" && play.side
                        ? play.side
                        : undefined
                  const cover = bmId != null ? mapCovers.get(bmId) : undefined
                  const played = Boolean(winner) || play?.status === "done"
                  return (
                    <div key={`${slot}-${index}`} className="public-pick-rundown__row">
                      {cover ? (
                        <img className="public-pick-rundown__thumb" src={cover} alt="" />
                      ) : (
                        <span className="public-pick-rundown__thumb public-pick-rundown__thumb--empty" aria-hidden />
                      )}
                      <Text>
                        {slot}
                        <Text muted> · {sideName(pick.side)}</Text>
                      </Text>
                      {winner ? (
                        <Badge variant="outline">{sideName(winner)}</Badge>
                      ) : (
                        <Badge variant="outline">{played ? t("edition.schedulePlayed") : t("edition.scheduleUpcoming")}</Badge>
                      )}
                    </div>
                  )
                })}
              </Stack>
            )}
          </div>
          <Text muted>
            {homeLabel} {draft.score.red} – {draft.score.blue} {awayLabel}
          </Text>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}