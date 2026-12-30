"use client"

import type { TeamListItemView } from "@osutourney/contracts/entity-views"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { getEdition, getTeamRecords, listTeams } from "@/lib/dashboard-api"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { UNASSIGNED, facetValues } from "@/lib/list-filters"
import { statusText } from "@/components/status-chip"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, type Row } from "@/features/teams/teams-model"

export function useTeamsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const teamBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/teams`
  const router = useRouter()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["teams", "players"], ["team", "roster", "player"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const [assignFor, setAssignFor] = useState<Row | null>(null)

  const query = useQuery({
    queryKey: ["teams", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listTeams(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            division: filters.values.division,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const records = useQuery({
    queryKey: ["team-records", edition_id],
    queryFn: () => getTeamRecords(edition_id),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
    enabled: modules.multiDivision,
  })

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })

  const page = useMemo(() => asPagedList<TeamListItemView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const recordByTeam = useMemo(
    () => new Map((records.data ?? []).map((record) => [String(record.team_id), record])),
    [records.data],
  )
  const divisionName = useMemo(
    () =>
      new Map(
        (divisions.data ?? []).map((value) => {
          const division = value as Row
          return [String(division.id), String(division.name ?? division.slug ?? division.id)]
        }),
      ),
    [divisions.data],
  )

  const rows = all

  const statusOptions = facetValues(page.meta.facets?.statuses, all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: statusText(t, "team", value),
  }))
  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]

  return {
    t,
    edition_id,
    teamBase,
    router,
    qc,
    modules,
    filters,
    paging,
    assignFor,
    setAssignFor,
    query,
    edition,
    page,
    recordByTeam,
    divisionName,
    rows,
    statusOptions,
    divisionOptions,
  }
}

export type TeamsPageModel = ReturnType<typeof useTeamsPage>
