"use client"

import type { GroupStageView, GroupTable, GroupTableRow } from '@osutourney/rules/group-stage';
import { Button, EmptyState, LoadingState, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { DataTable } from "@/components/data-table"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import { drawGroupStage, finalizeGroupStage, getGroupStage } from "@/features/competition/api"
import { GroupCloseDialog } from "@/features/competition/group-close-dialog"
import { GroupDrawDialog } from "@/features/competition/group-draw-dialog"
import { groupLabel } from "@/features/competition/group-label"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** A group stage round: draw, tables and closing. `team` and `query` only filter the tables. */
export function GroupStagePanel({
  roundId,
  teamName,
  team = "",
  query = "",
}: {
  roundId: number
  teamName: (id: number) => string
  team?: string
  query?: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [drawing, setDrawing] = useState(false)
  const [closing, setClosing] = useState(false)

  const stage = useQuery({ queryKey: ["group-stage", roundId], queryFn: () => getGroupStage(roundId) })
  useEffect(() => {
    if (stage.isError) notify.error(stage.error)
  }, [stage.isError, stage.error, notify])

  const applied = (view: GroupStageView) => {
    qc.setQueryData(["group-stage", roundId], view)
    for (const key of ["rounds", "matches", "lobbies", "brackets", "bracket-nodes"]) {
      void qc.invalidateQueries({ queryKey: [key] })
    }
  }
  const redraw = useMutation({
    mutationFn: () => drawGroupStage(roundId),
    onSuccess: applied,
    onError: (error) => notify.error(error),
  })
  const reopen = useMutation({
    mutationFn: () => finalizeGroupStage(roundId, { closed: false }),
    onSuccess: applied,
    onError: (error) => notify.error(error),
  })

  if (stage.isLoading) return <LoadingState />
  const view = stage.data
  if (!view) return null

  const confirmRedraw = async () => {
    const ok = view.groups.length === 0 || await feedback.confirm({
      title: t("dashboard:groups.redrawTitle"),
      description: t("dashboard:groups.redrawBody"),
    })
    if (ok) redraw.mutate()
  }
  const confirmReopen = async () => {
    const ok = await feedback.confirm({
      title: t("dashboard:groups.reopenTitle"),
      description: t("dashboard:groups.reopenBody"),
    })
    if (ok) reopen.mutate()
  }

  const drawn = view.groups.some((group) => group.bracket_id != null)
  const canDraw = view.config != null && view.ready && !view.closed && !view.started
  const search = query.trim().toLowerCase()
  const visible = view.groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) =>
        (!team || String(row.teamId) === team)
        && (!search || teamName(row.teamId).toLowerCase().includes(search))),
    }))
    .filter((group) => group.rows.length > 0)
  const resolveHint = () => {
    if (!view.config) return t("dashboard:groups.notConfigured")
    if (!view.ready) return t("dashboard:groups.waitingQualifiers")
    if (view.closed) return t("dashboard:groups.closedHint")
    if (!drawn) return t("dashboard:groups.notDrawn")
    return null
  }
  const hint = resolveHint()

  return (
    <Stack spacing="loose">
      <Toolbar>
        {view.closed ? (
          <StatusChip kind="round" status="finished" label={t("dashboard:groups.closed")} />
        ) : null}
        {canDraw && view.config?.draw !== "manual" ? (
          <Button variant="outline" loading={redraw.isPending} onClick={() => void confirmRedraw()}>
            {drawn ? t("dashboard:groups.redraw") : t("dashboard:groups.drawNow")}
          </Button>
        ) : null}
        {canDraw ? (
          <Button variant="outline" onClick={() => setDrawing(true)}>
            {t("dashboard:groups.editDraw")}
          </Button>
        ) : null}
        {view.config && drawn && !view.closed ? (
          <Button onClick={() => setClosing(true)}>{t("dashboard:groups.close")}</Button>
        ) : null}
        {view.closed ? (
          <Button variant="outline" loading={reopen.isPending} onClick={() => void confirmReopen()}>
            {t("dashboard:groups.reopen")}
          </Button>
        ) : null}
      </Toolbar>
      {hint ? <Text muted>{hint}</Text> : null}
      {view.groups.length === 0 ? (
        <EmptyState title={t("dashboard:groups.empty")} description={t("dashboard:groups.emptyHint")} />
      ) : null}

      <div className="page-grid page-grid--cards">
        {visible.map((group) => (
          <Panel key={group.bracket_id ?? group.name}>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{groupLabel(t, group.name)}</Text>
              {group.pending > 0 ? (
                <Text muted>{t("dashboard:groups.pending", { count: group.pending })}</Text>
              ) : null}
            </Panel.Header>
            <Panel.Body>
              <GroupStandings group={group} configured={view.config != null} teamName={teamName} />
            </Panel.Body>
          </Panel>
        ))}
      </div>

      {drawing ? (
        <GroupDrawDialog view={view} teamName={teamName} onClose={() => setDrawing(false)} onSaved={applied} />
      ) : null}
      {closing ? (
        <GroupCloseDialog view={view} teamName={teamName} onClose={() => setClosing(false)} onClosed={applied} />
      ) : null}
    </Stack>
  )
}

function GroupStandings({
  group,
  configured,
  teamName,
}: {
  group: GroupTable
  configured: boolean
  teamName: (id: number) => string
}) {
  const { t } = useSiteI18n()
  const labels = {
    winners: t("dashboard:groups.toWinners"),
    losers: t("dashboard:groups.toLosers"),
    out: t("dashboard:groups.toOut"),
  }
  return (
    <DataTable<GroupTableRow & { id: number }>
      rows={group.rows.map((row) => ({ ...row, id: row.teamId }))}
      columns={[
        { key: "rank", header: "#", cell: (row) => row.rank },
        { key: "team", header: t("dashboard:rows.team"), cell: (row) => teamName(row.teamId) },
        { key: "record", header: t("dashboard:groups.record"), cell: (row) => `${row.wins}-${row.losses}` },
        { key: "maps", header: t("dashboard:groups.maps"), cell: (row) => `${row.mapsWon}-${row.mapsLost}` },
        {
          key: "diff",
          header: t("dashboard:groups.diff"),
          cell: (row) => (row.mapDiff > 0 ? `+${row.mapDiff}` : row.mapDiff),
        },
        ...(configured
          ? [{
              key: "destination",
              header: t("dashboard:groups.destination"),
              cell: (row: GroupTableRow) => (
                <StatusChip
                  kind="team"
                  status={row.destination === "out" ? "pending" : "accepted"}
                  label={labels[row.destination]}
                />
              ),
            }]
          : []),
      ]}
    />
  )
}
