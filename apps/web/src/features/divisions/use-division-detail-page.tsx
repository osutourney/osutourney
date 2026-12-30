"use client"

import type { TeamListItemView } from "@osutourney/contracts/entity-views"
import type { DivisionPoolEntryView } from "@osutourney/contracts/read-views"
import { Checkbox } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { listTeams } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import {
  completeDivision,
  confirmDivisionWinner,
  getDivisionPool,
  getDivisionRecommendations,
  listEditionDivisions,
  startDivision,
  type DivisionPoolType,
} from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { UNASSIGNED } from "@/lib/list-filters"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, rowId, type Row, divisionOf, memberKey } from "@/features/divisions/division-detail-model"

export function useDivisionDetailPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const { lng, guild_id, tournament_id, edition_id, division_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    division_id: string
  }>()
  useEditionRealtime(edition_id, ["division-assignment"], ["division", "edition"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const type: DivisionPoolType = filters.values.type === "team" ? "team" : "player"
  const view = filters.values.view === "unassigned" ? "unassigned" : "members"
  const canManage = useEditionCan(edition_id, ["manageAll"])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [assignOpen, setAssignOpen] = useState(false)
  const [winner, setWinner] = useState("")

  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const scope = view === "unassigned" ? UNASSIGNED : division_id
  const pool = useQuery({
    queryKey: ["division-assignment", "pool", edition_id, type, scope, filters.values.q, paging.page, paging.limit],
    queryFn: () =>
      getDivisionPool(edition_id, {
        type,
        unassignedOnly: false,
        ...withPageParams({ q: filters.values.q, scope, division_id }, paging.page, paging.limit),
      }),
  })
  const recommendations = useQuery({
    queryKey: ["division-assignment", "recommendations", edition_id, type],
    queryFn: () => getDivisionRecommendations(edition_id, type),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id, division_id],
    queryFn: () => listTeams({ edition_id, division: division_id }),
  })

  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const division = divisionRows.find((row) => rowId(row) === division_id) ?? null
  const poolPage = useMemo(() => asPagedList<DivisionPoolEntryView>(pool.data, paging.limit), [pool.data, paging.limit])
  const poolRows = poolPage.items
  const divisionName = useMemo(
    () => new Map(divisionRows.map((row) => [rowId(row), labelOf(row)])),
    [divisionRows],
  )
  const recommendedBy = useMemo(() => {
    const map = new Map<string, string>()
    for (const value of recommendations.data ?? []) {
      const rec = value as Row
      const entry = (rec.entry ?? {}) as Row
      if (rec.recommended_division_id == null) continue
      map.set(`${String(entry.type ?? type)}:${String(entry.id ?? "")}`, String(rec.recommended_division_id))
    }
    return map
  }, [recommendations.data, type])

  const memberCount = Number(poolPage.meta.members ?? poolRows.filter((row) => divisionOf(row) === division_id).length)
  const unassignedCount = Number(poolPage.meta.unassigned ?? poolRows.filter((row) => divisionOf(row) === UNASSIGNED).length)
  const tabRows = poolRows

  const refresh = () => void qc.invalidateQueries({ queryKey: ["division-assignment"] })
  const onError = (error: unknown) => notify.error(error)

  const start = useMutation({
    mutationFn: () => startDivision(edition_id, division_id),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.started"))
      refresh()
    },
    onError,
  })
  const complete = useMutation({
    mutationFn: () => completeDivision(edition_id, division_id, winner || undefined),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.completed"))
      refresh()
    },
    onError,
  })
  const confirmWinner = useMutation({
    mutationFn: (chosen: string) => confirmDivisionWinner(edition_id, division_id, chosen),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.winnerConfirmed"))
      refresh()
    },
    onError,
  })

  async function changeStatus(next: string | null) {
    const current = String(division?.status ?? "pending")
    if (!next || next === current) return
    const ok = await feedback.confirm({
      title: t("dashboard:divisions.statusConfirmTitle", { status: t(`dashboard:divisions.status.${next}`) }),
      description: t("dashboard:divisions.statusConfirmBody"),
      confirmLabel: t("dashboard:common.confirm"),
    })
    if (!ok) return
    if (next === "running") start.mutate()
    if (next === "completed") complete.mutate()
  }

  function toggle(key: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }
  const allSelected = tabRows.length > 0 && tabRows.every((row) => selected.has(memberKey(row, type)))
  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(tabRows.map((row) => memberKey(row, type))) : new Set())

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`

  const memberColumns = [
    {
      key: "check",
      header: <Checkbox checked={allSelected} onCheckedChange={(checked) => toggleAll(checked === true)} />,
      cell: (row: Row) => (
        <Checkbox
          checked={selected.has(memberKey(row, type))}
          onCheckedChange={(checked) => toggle(memberKey(row, type), checked === true)}
        />
      ),
    },
    { key: "name", header: t("dashboard:divisions.name"), cell: (row: Row) => String(row.name ?? row.id) },
    { key: "rank", header: t("dashboard:divisions.rank"), cell: (row: Row) => (row.rank == null ? "—" : String(row.rank)) },
    {
      key: "recommended",
      header: t("dashboard:divisions.recommended"),
      cell: (row: Row) => {
        const id = recommendedBy.get(memberKey(row, type))
        if (!id) return "—"
        const label = divisionName.get(id) ?? id
        return id === divisionOf(row) ? label : `${label} · ${t("dashboard:divisions.outsideRecommendation")}`
      },
    },
    {
      key: "status",
      header: t("dashboard:common.colStatus"),
      cell: (row: Row) => <StatusChip kind={type === "team" ? "team" : "player"} status={String(row.status ?? "pending")} />,
    },
  ]

  const status = String(division?.status ?? "pending")
  const confirmed = division?.winnerConfirmedAt != null
  const chosenWinner = winner || String(division?.winnerTeamId ?? "")
  const winnerOptions = asPagedList<TeamListItemView>(teams.data ?? []).items
    .filter((team) => String(team.division_id ?? "") === division_id)
    .map((team) => ({ value: rowId(team), label: labelOf(team) }))
  const busy = start.isPending || complete.isPending || confirmWinner.isPending

  return {
    t,
    edition_id,
    division_id,
    filters,
    paging,
    type,
    view,
    canManage,
    selected,
    setSelected,
    assignOpen,
    setAssignOpen,
    setWinner,
    divisions,
    pool,
    divisionRows,
    division,
    poolPage,
    memberCount,
    unassignedCount,
    tabRows,
    refresh,
    confirmWinner,
    changeStatus,
    editionBase,
    memberColumns,
    status,
    confirmed,
    chosenWinner,
    winnerOptions,
    busy,
  }
}

export type DivisionDetailPageModel = ReturnType<typeof useDivisionDetailPage>
