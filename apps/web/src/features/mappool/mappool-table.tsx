"use client"

import type { MapRating } from '@osutourney/contracts/community';
import { playedBeatmapStats } from '@osutourney/contracts/beatmap-stats';
import { SlotChip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osutourney/ui"
import { IconHash, IconTerminal2 } from "@tabler/icons-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { beatmapOsuId, beatmapStarLabel, mpCommandsForBeatmapRows, type BeatmapRecord } from "@/features/mappool/beatmap-card"
import { Reviewers } from "@/features/mappool/reviewers"
import { asRecord } from "@/lib/format-record"
import { formatBeatmapDuration } from "@/lib/osu-beatmap"
import "./mappool-table.css"

const dash = (value: unknown) => (value == null || value === "" ? "—" : String(value))

/** The whole pool as a pooling sheet: one line per map, stats side by side. */
export function MappoolTable({
  beatmaps,
  base,
  slotColors,
  ratings,
  actions,
}: {
  beatmaps: BeatmapRecord[]
  /** Dashboard URL of the pool. */
  base: string
  slotColors?: Record<string, string> | null
  /** By osu! beatmap id; omitted for who may not read the feedback. */
  ratings?: Record<string, MapRating>
  actions: (beatmap: BeatmapRecord) => ReactNode
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()

  const copy = (text: string, message: string) => {
    void navigator.clipboard.writeText(text).then(() => notify.success(message), notify.error)
  }

  return (
    <Table className="mappool-table">
      <TableHeader>
        <TableRow>
          <TableHead>{t("dashboard:mappools.fieldSlot")}</TableHead>
          <TableHead>{t("dashboard:mappools.colMap")}</TableHead>
          <TableHead>★</TableHead>
          <TableHead>BPM</TableHead>
          <TableHead>{t("dashboard:mappools.colLength")}</TableHead>
          <TableHead>CS</TableHead>
          <TableHead>AR</TableHead>
          <TableHead>OD</TableHead>
          <TableHead>{t("dashboard:mappools.fieldMapper")}</TableHead>
          <TableHead>{t("dashboard:mappools.fieldComment")}</TableHead>
          {ratings ? <TableHead>{t("dashboard:mappools.colRating")}</TableHead> : null}
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {beatmaps.map((beatmap) => {
          const meta = asRecord(beatmap.metadata) ?? {}
          const slot = String(beatmap.slot ?? "")
          const played = playedBeatmapStats(meta, slot, beatmap.mods, beatmap.gamemode)
          const osuId = beatmapOsuId(beatmap)
          const rating = ratings?.[String(osuId)]
          const cover = String(meta.coverUrl ?? meta.cover_url ?? "")
          const difficulty = beatmap.difficulty ? ` [${String(beatmap.difficulty)}]` : ""
          return (
            <TableRow key={String(beatmap.id)}>
              <TableCell><SlotChip slot={slot} colors={slotColors} /></TableCell>
              <TableCell>
                <Link href={`${base}/maps/${String(osuId)}`} className="mappool-table__map">
                  {cover ? <img src={cover} alt="" className="mappool-table__cover" loading="lazy" /> : null}
                  <span>{beatmap.artist ? `${String(beatmap.artist)} - ` : ""}{String(beatmap.title ?? osuId)}{difficulty}</span>
                </Link>
              </TableCell>
              <TableCell className="table__cell--nowrap">{beatmapStarLabel(beatmap)}</TableCell>
              <TableCell>{dash(played.bpm)}</TableCell>
              <TableCell>{played.duration ? formatBeatmapDuration(played.duration) : "—"}</TableCell>
              <TableCell>{dash(played.cs)}</TableCell>
              <TableCell>{dash(played.ar)}</TableCell>
              <TableCell>{dash(played.od)}</TableCell>
              <TableCell>{dash(beatmap.mapper)}</TableCell>
              <TableCell>{dash(meta.comment)}</TableCell>
              {ratings ? (
                <TableCell>
                  <strong>{rating?.average != null ? rating.average.toFixed(1) : "—"}</strong>
                  <Reviewers reviewers={rating?.reviewers ?? []} />
                </TableCell>
              ) : null}
              <TableCell className="table__cell--nowrap">
                <IconAction
                  label={t("dashboard:mappools.copyMp")}
                  onClick={() => copy(mpCommandsForBeatmapRows([beatmap]), t("dashboard:mappools.mpCopied"))}
                >
                  <IconTerminal2 size={16} />
                </IconAction>
                <IconAction
                  label={t("dashboard:mappools.copyId")}
                  onClick={() => copy(String(osuId), t("dashboard:mappools.idCopied"))}
                >
                  <IconHash size={16} />
                </IconAction>
                {actions(beatmap)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
