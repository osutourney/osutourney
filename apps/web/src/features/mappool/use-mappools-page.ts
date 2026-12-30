"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import type { MappoolListItemView } from "@osutourney/contracts/entity-views"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { getStarSummaries } from "@/lib/dashboard-api"
import { useUrlFilters } from "@/lib/use-url-filters"
import { listMappools } from "@/features/mappool/api"
import { useNotify } from "@/components/notify/toast"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { getGuildBilling } from "@/features/billing/api"
import { getEdition } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import { readEditionSettings, resolveSlotColors } from "@/lib/edition-config"
import { FILTER_KEYS } from "@/features/mappool/mappools-model"

export function useMappoolsPage() {
  const { t } = useSiteI18n()
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const mappoolBase = `/${lng}/dashboard/${tournament_id}/${edition_id}/mappools`
  const notify = useNotify()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["mappools", "mappool"], ["mappool", "beatmap"])

  const canModify = useEditionCan(edition_id, ["modifyMappools"])
  const [createOpen, setCreateOpen] = useState(false)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const query = useQuery({
    queryKey: ["mappools", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMappools(
        edition_id,
        withPageParams(
          { q: filters.values.q, visibility: filters.values.visibility },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])

  const summaries = useQuery({
    queryKey: ["star-summaries", edition_id],
    queryFn: () => getStarSummaries(edition_id),
  })

  const page = useMemo(() => asPagedList<MappoolListItemView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const summaryByPool = useMemo(
    () => new Map((summaries.data?.mappools ?? []).map((item) => [String(item.mappool_id), item])),
    [summaries.data],
  )
  const rows = all
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["mappools", edition_id] })
  }

  return {
    t,
    guild_id,
    edition_id,
    mappoolBase,
    canModify,
    createOpen,
    setCreateOpen,
    filters,
    paging,
    query,
    edition,
    donorActive,
    page,
    all,
    summaryByPool,
    rows,
    slotColors,
    refresh,
  }
}

export type MappoolsPageModel = ReturnType<typeof useMappoolsPage>
