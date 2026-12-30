"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { rowsOf } from "@/lib/paged-list"
import { getMappool, listMappools } from "@/features/mappool/api"
import { getGuildBilling } from "@/features/billing/api"
import { getEdition } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import { readEditionSettings, resolveSlotColors } from "@/lib/edition-config"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useState } from "react"
import { packOf } from "@/features/mappool/mappool-detail-model"

export function useMappoolDetailPage() {
  const { t } = useSiteI18n()
  const { lng, tournament_id, edition_id, mappool_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
    mappool_id: string
  }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const base = `/${lng}/dashboard/${tournament_id}/${edition_id}`
  const qc = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [tab, setTab] = useState<"selected" | "suggestions">("selected")
  useEditionRealtime(edition_id, ["mappool", mappool_id], ["mappool", "beatmap"])

  const detail = useQuery({
    queryKey: ["mappool", mappool_id],
    queryFn: () => getMappool(mappool_id),
    // The worker builds the pack: ask again until it says how it went.
    refetchInterval: (query) => (packOf(query.state.data).status === "building" ? 5000 : false),
  })

  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const pools = useQuery({ queryKey: ["mappools", edition_id], queryFn: () => listMappools(edition_id) })
  const siblings = rowsOf(pools.data)
  const slotColors = resolveSlotColors(readEditionSettings(edition.data?.settings))
  const canModify = useEditionCan(edition_id, ["modifyMappools"])
  const canSeeSuggestions = useEditionCan(edition_id, ["viewHiddenMappools"])
  const canEditBeatmaps = useEditionCan(edition_id, ["modifyMappools", "modifyOwnMappedBeatmaps"])
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  return {
    t,
    guild_id,
    edition_id,
    mappool_id,
    base,
    qc,
    editOpen,
    setEditOpen,
    tab,
    setTab,
    detail,
    edition,
    siblings,
    slotColors,
    canModify,
    canSeeSuggestions,
    canEditBeatmaps,
    donorActive,
  }
}

export type MappoolDetailPageModel = ReturnType<typeof useMappoolDetailPage>
