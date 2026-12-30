"use client"

import type { DivisionPoolEntryView } from "@osutourney/contracts/read-views"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { getEdition } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import {
  autoAssignDivisions,
  beginCompetition,
  deleteEditionDivision,
  finalizeDivisionAssignment,
  getDivisionPool,
  listEditionDivisions,
  previewAutoAssignment,
} from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { usePendingAppeals } from "@/features/screening/use-pending-appeals"
import { asPagedList } from "@/lib/paged-list"
import { type Row, countPlayersByDivision, rowId, countByDivision } from "@/features/divisions/divisions-model"

export function useDivisionsPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  useEditionRealtime(edition_id, ["division-assignment"], ["division", "edition"])
  // Hosts run the division lifecycle; scoped roster staff only move members.
  const canManage = useEditionCan(edition_id, ["manageAll"])
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Row | null>(null)

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const players = useQuery({
    queryKey: ["division-assignment", "pool", edition_id, "player", "all"],
    queryFn: () => getDivisionPool(edition_id, { type: "player", unassignedOnly: false }),
  })
  const teams = useQuery({
    queryKey: ["division-assignment", "pool", edition_id, "team", "all"],
    queryFn: () => getDivisionPool(edition_id, { type: "team", unassignedOnly: false }),
  })

  const editionStatus = String(edition.data?.status ?? "")
  const isAssignment = editionStatus === "assignment"
  const canLaunch = editionStatus === "screening" || editionStatus === "assignment"
  const pendingAppeals = usePendingAppeals(edition_id, canLaunch && canManage)
  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const singleDivision = divisionRows.length === 1
  const playerRows = useMemo(() => asPagedList<DivisionPoolEntryView>(players.data).items, [players.data])
  const teamRows = useMemo(() => asPagedList<DivisionPoolEntryView>(teams.data).items, [teams.data])
  const playerCounts = useMemo(() => {
    const counts = countPlayersByDivision(playerRows, teamRows)
    // Single-division editions: unassigned roster is treated as that division.
    if (singleDivision && divisionRows[0]) {
      const only = rowId(divisionRows[0])
      const loose = counts.get("") ?? 0
      if (loose > 0) {
        counts.set(only, (counts.get(only) ?? 0) + loose)
        counts.set("", 0)
      }
    }
    return counts
  }, [playerRows, teamRows, singleDivision, divisionRows])
  const teamCounts = useMemo(() => {
    const counts = countByDivision(teamRows)
    if (singleDivision && divisionRows[0]) {
      const only = rowId(divisionRows[0])
      const loose = counts.get("") ?? 0
      if (loose > 0) {
        counts.set(only, (counts.get(only) ?? 0) + loose)
        counts.set("", 0)
      }
    }
    return counts
  }, [teamRows, singleDivision, divisionRows])
  const unassigned = (playerCounts.get("") ?? 0) + (teamCounts.get("") ?? 0)
  const poolPending = players.isLoading || teams.isLoading
  const poolError = players.error ?? teams.error

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const refresh = () => void qc.invalidateQueries({ queryKey: ["division-assignment"] })
  const onError = (error: unknown) => notify.error(error)

  const preview = useMutation({
    mutationFn: () => previewAutoAssignment(edition_id),
    onSuccess: (result) =>
      notify.success(t("dashboard:divisions.previewReady", { count: String(((result as Row).plans as unknown[] | undefined)?.length ?? 0) })),
    onError,
  })
  const auto = useMutation({
    mutationFn: () => autoAssignDivisions(edition_id),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.autoAssigned"))
      refresh()
    },
    onError,
  })
  const finalize = useMutation({
    mutationFn: () => finalizeDivisionAssignment(edition_id, true),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.finalized"))
      refresh()
      void qc.invalidateQueries({ queryKey: ["dash-edition", edition_id] })
    },
    onError,
  })
  const launch = useMutation({
    mutationFn: () => beginCompetition(edition_id, { startDivisions: true }),
    onSuccess: () => {
      notify.success(t("dashboard:edition.opsGuide.toasts.tournamentStarted"))
      refresh()
      void qc.invalidateQueries({ queryKey: ["dash-edition", edition_id] })
    },
    onError,
  })
  const remove = useMutation({
    mutationFn: (row: Row) => deleteEditionDivision(rowId(row)),
    onSuccess: () => {
      notify.success(t("dashboard:common.deleted"))
      refresh()
      void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
    },
    onError,
  })

  function openCreate() {
    setEditing(null)
    setFormOpen(true)
  }

  const isLoading = divisions.isLoading || poolPending

  return {
    t,
    feedback,
    edition_id,
    canManage,
    formOpen,
    setFormOpen,
    editing,
    setEditing,
    edition,
    divisions,
    isAssignment,
    canLaunch,
    pendingAppeals,
    divisionRows,
    singleDivision,
    playerCounts,
    teamCounts,
    unassigned,
    poolError,
    editionBase,
    preview,
    auto,
    finalize,
    launch,
    remove,
    openCreate,
    isLoading,
  }
}

export type DivisionsPageModel = ReturnType<typeof useDivisionsPage>
