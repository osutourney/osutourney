"use client"

import type { RoundView } from '@osutourney/contracts/competition-views';
import { EmptyState, LoadingState, Panel, Stack, Stat, Text, Toolbar } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { FilterSelect } from "@/components/list-filters"
import { labelOf } from "@/components/resource-list"
import { listRounds } from "@/features/competition/api"
import { getScoreStats, type ScoreStats } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList } from "@/lib/paged-list"
import { toEntityId } from "@/lib/public-id"


const EMPTY: ScoreStats = { slots: [], teams: [], players: [], leaderboards: [] }

const formatScore = (value: number) => value.toLocaleString()

/**
 * Round-filterable score mini-stats for a single team or player on dashboard detail pages.
 */
export function RosterScoreStats({
  editionId,
  teamId,
  playerId,
  playerName,
}: {
  editionId: string
  teamId?: string
  playerId?: string
  /** Optional map of player id → display name for team roster score tables. */
  playerName?: (id: string) => string
}) {
  const { t } = useSiteI18n()
  const [roundId, setRoundId] = useState("")

  const rounds = useQuery({
    queryKey: ["rounds", editionId],
    queryFn: () => listRounds(toEntityId(editionId)),
  })
  const scores = useQuery({
    queryKey: ["score-stats", editionId, roundId],
    queryFn: () => getScoreStats(editionId, roundId || undefined),
  })

  const roundOptions = useMemo(
    () =>
      asPagedList<RoundView>(rounds.data).items.map((round) => ({
        value: String(round.id),
        label: labelOf(round),
      })),
    [rounds.data],
  )

  const stats = scores.data ?? EMPTY
  const teamRow = useMemo(() => {
    if (!teamId) return null
    return stats.teams.find((row) => String(row.team_id) === teamId) ?? null
  }, [stats.teams, teamId])
  const playerRow = useMemo(() => {
    if (!playerId) return null
    return stats.players.find((row) => String(row.player_id) === playerId) ?? null
  }, [stats.players, playerId])
  const teamPlayers = useMemo(() => {
    if (!teamId) return []
    return stats.players.filter((row) => String(row.team_id) === teamId)
  }, [stats.players, teamId])

  const slotRows = useMemo(() => {
    if (!teamRow) return []
    return stats.slots.flatMap((slot) => {
      const entry = teamRow.slots[slot]
      if (!entry) return []
      return [{ id: slot, slot, ...entry }]
    })
  }, [teamRow, stats.slots])
  const teamPlayerRows = useMemo(
    () => teamPlayers.map((row) => ({ id: row.player_id, ...row })),
    [teamPlayers],
  )

  const hasData = Boolean(playerRow || slotRows.length > 0 || teamPlayerRows.length > 0)

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:stats.miniTitle")}</Text>
          <FilterSelect
            label={t("dashboard:stats.selectRound")}
            value={roundId}
            onChange={setRoundId}
            options={roundOptions}
          />
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          {scores.isLoading ? <LoadingState /> : null}
          {!scores.isLoading && !hasData ? (
            <EmptyState title={t("dashboard:stats.miniEmpty")} description={t("dashboard:stats.emptyScoresHint")} />
          ) : null}

          {playerRow ? (
            <div className="page-grid page-grid--cards">
              <Panel variant="glass" tight>
                <Stat label={t("dashboard:stats.colPlays")} value={playerRow.plays} size="sm" />
              </Panel>
              <Panel variant="glass" tight>
                <Stat label={t("dashboard:stats.colBest")} value={formatScore(playerRow.best)} size="sm" />
              </Panel>
              <Panel variant="glass" tight>
                <Stat
                  label={t("dashboard:stats.colAverage")}
                  value={formatScore(Math.round(playerRow.average))}
                  size="sm"
                />
              </Panel>
              <Panel variant="glass" tight>
                <Stat
                  label={t("dashboard:stats.colAccuracy")}
                  value={
                    playerRow.accuracy == null ? "—" : `${playerRow.accuracy.toFixed(2)}%`
                  }
                  size="sm"
                />
              </Panel>
            </div>
          ) : null}

          {teamRow && slotRows.length > 0 ? (
            <DataTable
              rows={slotRows}
              columns={[
                { key: "slot", header: t("dashboard:stats.draftSlot"), cell: (row) => String(row.slot) },
                {
                  key: "average",
                  header: t("dashboard:stats.colAverage"),
                  cell: (row) => formatScore(Math.round(Number(row.average))),
                },
                {
                  key: "best",
                  header: t("dashboard:stats.colBest"),
                  cell: (row) => formatScore(Number(row.best)),
                },
                {
                  key: "plays",
                  header: t("dashboard:stats.colPlays"),
                  cell: (row) => String(row.plays),
                },
              ]}
            />
          ) : null}

          {teamPlayerRows.length > 0 ? (
            <DataTable
              rows={teamPlayerRows}
              columns={[
                {
                  key: "player",
                  header: t("dashboard:common.colPlayer"),
                  cell: (row) => {
                    const id = String(row.player_id)
                    return playerName?.(id) ?? id
                  },
                },
                {
                  key: "average",
                  header: t("dashboard:stats.colAverage"),
                  cell: (row) => formatScore(Math.round(Number(row.average))),
                },
                {
                  key: "best",
                  header: t("dashboard:stats.colBest"),
                  cell: (row) => formatScore(Number(row.best)),
                },
                {
                  key: "plays",
                  header: t("dashboard:stats.colPlays"),
                  cell: (row) => String(row.plays),
                },
              ]}
            />
          ) : null}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
