"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import type { TeamListItemView } from "@osutourney/contracts/entity-views"
import type { ScheduleRequestView } from "@osutourney/contracts/read-views"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { getGuildBilling } from "@/features/billing/api"
import { autoScheduleEdition } from "@/features/competition/api"
import { listTeams } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/lib/ops-rows"
import { approveScheduleRequest, listScheduleRequests, rejectScheduleRequest } from "@/features/sheets/api"
import { optionValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS } from "@/features/scheduling/edition-scheduling-model"

export function useEditionSchedulingPage() {
  const { t } = useSiteI18n()
  const { edition_id, tournament_id } = useParams<{ edition_id: string; tournament_id: string }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const notify = useNotify()
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [rejectId, setRejectId] = useState<number | null>(null)
  const [rejectReason, setRejectReason] = useState("")

  const query = useQuery({
    queryKey: ["schedule-requests", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listScheduleRequests(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            status: filters.values.status,
            team: filters.values.team,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  const refresh = () => void qc.invalidateQueries({ queryKey: ["schedule-requests", edition_id] })

  const approve = useMutation({
    mutationFn: (id: number) => approveScheduleRequest(id),
    onSuccess: () => {
      notify.success(t("dashboard:scheduling.approved"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })
  const reject = useMutation({
    mutationFn: () => {
      if (rejectId === null) throw new Error("missing request")
      return rejectScheduleRequest(rejectId, rejectReason)
    },
    onSuccess: () => {
      notify.success(t("dashboard:scheduling.rejected"))
      setRejectId(null)
      refresh()
    },
    onError: (e) => notify.error(e),
  })
  const autoSchedule = useMutation({
    mutationFn: () => autoScheduleEdition(edition_id),
    onSuccess: () => notify.success(t("dashboard:competition.autoScheduleQueued")),
    onError: (e) => notify.error(e),
  })

  const page = useMemo(() => asPagedList<ScheduleRequestView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const teamName = useMemo(
    () => new Map(asPagedList<TeamListItemView>(teams.data ?? []).items.map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )

  const rows = all

  const statusOptions = optionValues(all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: humanizeOptionLabel(value),
  }))
  const teamOptions = [...teamName.entries()].map(([value, label]) => ({ value, label }))

  return {
    t,
    guild_id,
    filters,
    paging,
    rejectId,
    setRejectId,
    rejectReason,
    setRejectReason,
    query,
    donorActive,
    approve,
    reject,
    autoSchedule,
    page,
    all,
    teamName,
    rows,
    statusOptions,
    teamOptions,
  }
}

export type EditionSchedulingPageModel = ReturnType<typeof useEditionSchedulingPage>
