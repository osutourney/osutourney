"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { RecordDetail } from "@/components/record-detail"
import { asRecord, asRecordArray, formatCell } from "@/lib/format-record"
import { StatusChip } from "@/components/status-chip"

export function LobbyAdvancementPanel({ data }: { data: unknown }) {
  const record = asRecord(data)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>No advancement target — save bracket and round ids above.</Text>
        </Panel.Body>
      </Panel>
    )
  }
  return (
    <RecordDetail
      title="Advancement target"
      data={record}
      fields={[
        "bracket_id",
        "bracketId",
        "round_id",
        "roundId",
        "autoApplyAfterSec",
        "auto_apply_after_sec",
        "applied_at",
        "appliedAt",
      ]}
    />
  )
}

export function LobbyDraftPanel({ data }: { data: unknown }) {
  const record = asRecord(data)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>No draft state yet — use draft actions to start.</Text>
        </Panel.Body>
      </Panel>
    )
  }

  const picks = asRecordArray(record.picks ?? record.history)
  const score = asRecord(record.score)

  return (
    <Stack spacing="loose">
      <RecordDetail
        title="Draft"
        data={record}
        fields={[
          "phase",
          "status",
          "red_team_id",
          "redTeamId",
          "blue_team_id",
          "blueTeamId",
          "turn",
          "pool_id",
          "poolId",
        ]}
      />
      {score ? (
        <dl className="record-detail">
          <div className="record-detail__row">
            <dt className="record-detail__key">Score · red</dt>
            <dd className="record-detail__value">{formatCell(score.red ?? score.home)}</dd>
          </div>
          <div className="record-detail__row">
            <dt className="record-detail__key">Score · blue</dt>
            <dd className="record-detail__value">{formatCell(score.blue ?? score.away)}</dd>
          </div>
        </dl>
      ) : null}
      <DataTable
        rows={picks}
        emptyTitle="No picks logged"
        columns={[
          { key: "action", header: "Action", cell: (row) => formatCell(row.action ?? row.type) },
          { key: "team", header: "Team", cell: (row) => formatCell(row.team_id ?? row.teamId) },
          { key: "map", header: "Map", cell: (row) => formatCell(row.beatmap_id ?? row.beatmapId ?? row.map) },
          { key: "at", header: "At", cell: (row) => formatCell(row.at ?? row.created_at) },
        ]}
      />
    </Stack>
  )
}

export function LobbyOverviewPanel({ data }: { data: unknown }) {
  const record = asRecord(data)
  if (!record) return null

  const roles = asRecord(record.roles ?? record.assignments)

  return (
    <Stack spacing="loose">
      <RecordDetail
        title="Lobby"
        data={record}
        fields={[
          "id",
          "name",
          "status",
          "match_id",
          "matchId",
          "round_id",
          "roundId",
          "scheduled_at",
          "scheduledAt",
          "osu_match_id",
          "osuMatchId",
          "scores_locked",
          "scoresLocked",
          "edition_id",
          "editionId",
          "tournament_id",
          "tournamentId",
          "guild_id",
          "guildId",
          "bancho_channel",
          "banchoChannel",
          "created_at",
          "createdAt",
          "updated_at",
          "updatedAt",
        ]}
      />
      {roles ? (
        <dl className="record-detail">
          {Object.entries(roles).map(([role, userId]) => (
            <div key={role} className="record-detail__row">
              <dt className="record-detail__key">{role}</dt>
              <dd className="record-detail__value">
                {typeof userId === "string" ? userId : formatCell(userId)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {"status" in record ? (
        <StatusChip kind="lobby" status={String(record.status ?? "")} />
      ) : null}
    </Stack>
  )
}