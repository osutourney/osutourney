"use client"

import type React from "react"
import { Stack, Text } from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { RecordDetail } from "@/components/record-detail"
import { asRecordArray, formatCell } from "@/lib/format-record"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"

export function MatchInspectPanel({
  match,
  teamScores,
  mapScores,
  loading,
}: {
  match: unknown
  teamScores: unknown
  mapScores: unknown
  loading?: boolean
}) {
  const teamRows = asRecordArray(teamScores)
  const mapRows = asRecordArray(mapScores)

  return (
    <Stack spacing="loose">
      <RecordDetail
        title="Match"
        data={match}
        exclude={[]}
        fields={[
          "id",
          "name",
          "status",
          "round_id",
          "roundId",
          "bracket_id",
          "bracketId",
          "home_team_id",
          "homeTeamId",
          "away_team_id",
          "awayTeamId",
          "scheduled_at",
          "scheduledAt",
          "winner_team_id",
          "winnerTeamId",
        ]}
      />
      <DataTable
        loading={loading}
        rows={teamRows}
        emptyTitle="No team scores"
        columns={[
          {
            key: "team",
            header: "Team",
            cell: (row) => labelOf(row) || String(row.team_id ?? row.teamId ?? "—"),
          },
          { key: "score", header: "Score", cell: (row) => formatCell(row.score ?? row.points) },
          { key: "status", header: "Status", cell: (row) => String(row.status ?? "—") },
        ]}
      />
      <DataTable
        loading={loading}
        rows={mapRows}
        emptyTitle="No map scores"
        columns={[
          { key: "index", header: "#", cell: (row) => formatCell(row.index) },
          { key: "beatmap", header: "Beatmap", cell: (row) => formatCell(row.beatmap_id ?? row.beatmapId) },
          { key: "score", header: "Score", cell: (row) => formatCell(row.score) },
          {
            key: "winner",
            header: "Winner",
            cell: (row) => formatCell(row.winner_team_id ?? row.winnerTeamId),
          },
        ]}
      />
      {!match ? <Text muted>Enter a match id and load to inspect scores.</Text> : null}
    </Stack>
  )
}

export function RefereeReleaseTable({
  rows,
  loading,
  actions,
}: {
  rows: Record<string, unknown>[]
  loading?: boolean
  actions?: (row: Record<string, unknown>) => React.ReactNode
}) {
  return (
    <DataTable
      loading={loading}
      rows={rows}
      emptyTitle="No referee releases"
      actions={actions}
      columns={[
        {
          key: "match",
          header: "Match",
          cell: (row) => String(row.match_id ?? row.matchId ?? "—"),
        },
        {
          key: "status",
          header: "Status",
          cell: (row) => (
            <StatusChip kind="generic" status={String(row.status ?? "draft")} />
          ),
        },
        {
          key: "version",
          header: "Version",
          cell: (row) => formatCell(row.version ?? row.build),
        },
        {
          key: "published",
          header: "Published",
          cell: (row) => formatCell(row.published_at ?? row.publishedAt ?? row.created_at),
        },
      ]}
    />
  )
}