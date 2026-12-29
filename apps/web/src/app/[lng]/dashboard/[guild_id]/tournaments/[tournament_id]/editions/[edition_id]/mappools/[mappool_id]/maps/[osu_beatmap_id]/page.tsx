"use client"

import { notFound, useParams } from "next/navigation"
import { Suspense } from "react"
import { BeatmapView } from "@/features/mappool/beatmap-view"

export default function MappoolBeatmapPage() {
  const { lng, guild_id, tournament_id, edition_id, mappool_id, osu_beatmap_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    mappool_id: string
    osu_beatmap_id: string
  }>()
  if (!/^\d{1,10}$/.test(osu_beatmap_id)) notFound()
  return (
    <Suspense>
      <BeatmapView
        base={`/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/mappools/${mappool_id}`}
        editionId={edition_id}
        mappoolId={mappool_id}
        osuBeatmapId={Number(osu_beatmap_id)}
      />
    </Suspense>
  )
}
