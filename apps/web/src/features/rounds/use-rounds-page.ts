"use client"

import type { RoundView } from "@osutourney/contracts/competition-views"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { statusText } from "@/components/status-chip"
import { deleteRound, listRounds } from "@/features/competition/api"
import { getEdition, getStarSummaries } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { UNASSIGNED, facetValues } from "@/lib/list-filters"
import { toEntityId } from "@/lib/public-id"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, type Row, divisionIdOf, stageSortKey, statusOf } from "@/features/rounds/rounds-model"

export function useRoundsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["rounds", "divisions", "mappools"], ["round", "division", "structure", "mappool"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const canManage = useEditionCan(edition_id, ["manageAll"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false
  const [createOpen, setCreateOpen] = useState(false)

  const rounds = useQuery({
    queryKey: ["rounds", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listRounds(
        toEntityId(edition_id),
        withPageParams(
          {
            q: filters.values.q,
            division: filters.values.division,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const mappools = useQuery({
    queryKey: ["mappools", edition_id],
    queryFn: () => listMappools(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const summaries = useQuery({
    queryKey: ["star-summaries", edition_id],
    queryFn: () => getStarSummaries(edition_id),
  })

  const page = useMemo(() => asPagedList<RoundView>(rounds.data, paging.limit), [rounds.data, paging.limit])
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )
  const all = page.items
  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const divisionOrder = useMemo(
    () => new Map(divisionRows.map((row, index) => [String(row.id), index])),
    [divisionRows],
  )
  const divisionName = useMemo(
    () => new Map(divisionRows.map((row) => [String(row.id), labelOf(row)])),
    [divisionRows],
  )
  const poolRows = useMemo(() => (mappools.data ?? []) as Row[], [mappools.data])
  const poolsById = useMemo(
    () => new Map(poolRows.map((pool) => [String(pool.id), pool])),
    [poolRows],
  )
  const poolsByRoundId = useMemo(() => {
    const map = new Map<string, Row>()
    for (const pool of poolRows) {
      const roundId = pool.round_id ?? pool.roundId
      if (roundId != null && !map.has(String(roundId))) {
        map.set(String(roundId), pool)
      }
    }
    return map
  }, [poolRows])

  const summaryByRound = useMemo(
    () => new Map((summaries.data?.rounds ?? []).map((item) => [String(item.round_id), item])),
    [summaries.data],
  )
  const summaryByPool = useMemo(
    () => new Map((summaries.data?.mappools ?? []).map((item) => [String(item.mappool_id), item])),
    [summaries.data],
  )

  const showDivision = multiDivision && divisionRows.length > 1
  const rows = useMemo(() => {
    return [...all].sort((a, b) => {
      if (showDivision) {
        const divA = divisionIdOf(a)
        const divB = divisionIdOf(b)
        const ordA = divA ? (divisionOrder.get(divA) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER
        const ordB = divB ? (divisionOrder.get(divB) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER
        if (ordA !== ordB) return ordA - ordB
      }
      const stageDiff = stageSortKey(a) - stageSortKey(b)
      if (stageDiff !== 0) return stageDiff
      const idxDiff = Number(a.index ?? 0) - Number(b.index ?? 0)
      if (idxDiff !== 0) return idxDiff
      return Number(a.id ?? 0) - Number(b.id ?? 0)
    })
  }, [all, showDivision, divisionOrder])

  const roundHref = (row: Row) =>
    `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/rounds/${row.id}`

  async function remove(row: Row) {
    const ok = await feedback.confirm({
      title: t("dashboard:rowMenu.deleteTitle", { name: labelOf(row) }),
      description: t("dashboard:rowMenu.deleteBody"),
      destructive: true,
    })
    if (!ok) return
    const done = notify.pending(t("dashboard:common.deleting"))
    try {
      await deleteRound(String(row.id))
      done()
      notify.success(t("dashboard:competition.roundDeleted"))
      void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
    } catch (e) {
      done()
      notify.error(e)
    }
  }

  function menuFor(row: Row): RowAction[] {
    return [
      {
        key: "delete",
        label: t("dashboard:rowMenu.delete"),
        destructive: true,
        onSelect: () => void remove(row),
      },
    ]
  }

  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]
  const statusOptions = facetValues(page.meta.facets?.statuses, all, statusOf).map((value) => ({
    value,
    label: statusText(t, "round", value),
  }))

  return {
    t,
    edition_id,
    filters,
    paging,
    canManage,
    createOpen,
    setCreateOpen,
    rounds,
    edition,
    page,
    slotColors,
    all,
    divisionRows,
    divisionName,
    poolsById,
    poolsByRoundId,
    summaryByRound,
    summaryByPool,
    showDivision,
    rows,
    roundHref,
    menuFor,
    divisionOptions,
    statusOptions,
  }
}

export type RoundsPageModel = ReturnType<typeof useRoundsPage>
