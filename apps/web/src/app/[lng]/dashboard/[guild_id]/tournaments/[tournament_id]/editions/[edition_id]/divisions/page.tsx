"use client"

import type { DivisionPoolEntryView } from '@osutourney/contracts/read-views';
import { Button, EmptyState, LoadingState, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { DivisionFormDialog } from "@/features/competition/division-form-dialog"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { getEdition } from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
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
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { usePendingAppeals } from "@/features/screening/use-pending-appeals"
import { asPagedList } from "@/lib/paged-list"

type Row = Record<string, unknown>

const rowId = (row: Row) => String(row.id ?? "")

function divisionKeyOf(row: Row): string {
  const id = row.division_id ?? row.divisionId
  return id == null || id === "" ? "" : String(id)
}

function teamKeyOf(row: Row): string {
  const id = row.teamId ?? row.team_id
  return id == null || id === "" ? "" : String(id)
}

/** Count rows keyed by `division_id` / `divisionId` (empty = unassigned). */
function countByDivision(rows: Row[]) {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = divisionKeyOf(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/**
 * Players in a division: own `division_id`, or roster of a team already assigned
 * there (team assign does not cascade onto player rows).
 */
function countPlayersByDivision(players: Row[], teams: Row[]) {
  const teamDivision = new Map<string, string>()
  for (const team of teams) {
    const key = divisionKeyOf(team)
    if (key) teamDivision.set(rowId(team), key)
  }
  const counts = new Map<string, number>()
  const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)
  for (const player of players) {
    const direct = divisionKeyOf(player)
    if (direct) {
      bump(direct)
      continue
    }
    const teamId = teamKeyOf(player)
    const viaTeam = teamId ? teamDivision.get(teamId) ?? "" : ""
    bump(viaTeam)
  }
  return counts
}

/** Divisions overview: create, see counts and open one to place its players and teams. */
export default function DivisionsPage() {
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

  return (
    <EditionPageChrome
      title={t("dashboard:divisions.title")}
      description={t("dashboard:divisions.description")}
      actions={
        <Toolbar>
          {canLaunch && canManage && singleDivision ? (
            <Button disabled={pendingAppeals > 0} loading={launch.isPending} onClick={() => launch.mutate()}>
              {t("dashboard:edition.opsGuide.ctaByStep.startTournament")}
            </Button>
          ) : null}
          {isAssignment && canManage && !singleDivision ? (
            <>
              <Button variant="outline" loading={preview.isPending} onClick={() => preview.mutate()}>
                {t("dashboard:divisions.preview")}
              </Button>
              <Button variant="outline" loading={auto.isPending} onClick={() => auto.mutate()}>
                {t("dashboard:divisions.autoAssign")}
              </Button>
              <Button disabled={pendingAppeals > 0} loading={finalize.isPending} onClick={() => finalize.mutate()}>
                {t("dashboard:edition.opsGuide.ctaByStep.finalize")}
              </Button>
            </>
          ) : null}
          {isAssignment && canManage && singleDivision ? (
            <>
              <Button variant="outline" loading={auto.isPending} onClick={() => auto.mutate()}>
                {t("dashboard:divisions.autoAssign")}
              </Button>
            </>
          ) : null}
          {canManage ? <Button variant="outline" onClick={openCreate}>{t("dashboard:tournament.createDivision")}</Button> : null}
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <EditionOpsNextBanner
          editionId={edition_id}
          edition={(edition.data ?? null) as Row | null}
          editionBase={editionBase}
          stepIds={["startTournament", "assign", "finalize", "startDivisions"]}
        />
        {isAssignment && pendingAppeals > 0 ? (
          <Text muted>
            {t("dashboard:divisions.pendingAppeals", { count: String(pendingAppeals) })}{" "}
            <Link href={`${editionBase}/screenings`}>{t("dashboard:divisions.reviewAppeals")}</Link>
          </Text>
        ) : null}
        {unassigned > 0 ? (
          <Text muted>{t("dashboard:divisions.unassignedSummary", { count: String(unassigned) })}</Text>
        ) : null}
        {poolError ? <Text muted>{String(poolError)}</Text> : null}
        {isLoading ? <LoadingState /> : null}
        {!isLoading && divisionRows.length === 0 ? (
          <EmptyState title={t("dashboard:divisions.noDivisions")} description={t("dashboard:divisions.noDivisionsHint")}>
            {canManage ? <Button onClick={openCreate}>{t("dashboard:tournament.createDivision")}</Button> : null}
          </EmptyState>
        ) : null}

        {divisionRows.length > 0 ? (
          <DataTable
            loading={divisions.isLoading}
            error={divisions.error ? String(divisions.error) : null}
            rows={divisionRows}
            rowKey={rowId}
            columns={[
              {
                key: "name",
                header: t("dashboard:divisions.name"),
                cell: (row) => <Link href={`${editionBase}/divisions/${rowId(row)}`}>{labelOf(row)}</Link>,
              },
              {
                key: "status",
                header: t("dashboard:common.colStatus"),
                cell: (row) => <StatusChip kind="division" status={String(row.status ?? "pending")} />,
              },
              {
                key: "players",
                header: t("dashboard:divisions.players"),
                cell: (row) => String(playerCounts.get(rowId(row)) ?? 0),
              },
              {
                key: "teams",
                header: t("dashboard:divisions.teams"),
                cell: (row) => String(teamCounts.get(rowId(row)) ?? 0),
              },
              {
                key: "capacity",
                header: t("dashboard:divisions.capacity"),
                cell: (row) => (row.capacity == null ? "—" : String(row.capacity)),
              },
            ]}
            actions={(row) => (
              <Toolbar>
                <Link href={`${editionBase}/divisions/${rowId(row)}`}>
                  <Button size="sm" variant="outline">
                    {t("dashboard:divisions.open")}
                  </Button>
                </Link>
                {canManage ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(row)
                        setFormOpen(true)
                      }}
                    >
                      {t("dashboard:common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        void (async () => {
                          const ok = await feedback.confirm({
                            title: t("dashboard:tournament.deleteDivision"),
                            description: labelOf(row),
                            destructive: true,
                          })
                          if (ok) remove.mutate(row)
                        })()
                      }}
                    >
                      {t("dashboard:common.delete")}
                    </Button>
                  </>
                ) : null}
              </Toolbar>
            )}
          />
        ) : null}
      </Stack>

      <DivisionFormDialog open={formOpen} onOpenChange={setFormOpen} editionId={edition_id} division={editing} />
    </EditionPageChrome>
  )
}
