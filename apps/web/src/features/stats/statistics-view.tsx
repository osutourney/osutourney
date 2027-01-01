"use client"

import {
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
} from "@osutourney/ui"
import { IconDownload } from "@tabler/icons-react"
import { DataTable } from "@/components/data-table"
import { DraftPoolStats } from "@/features/dashboard/draft-pool-stats"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { rowUserRank } from "@/components/entity"
import { RowMenu } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { type Row, formatScore } from "@/features/stats/statistics-model"
import type { StatisticsPageModel } from "@/features/stats/use-statistics-page"

function accuracyRatio(raw: number) {
  if (!Number.isFinite(raw)) return 0
  return raw <= 1 ? raw : raw / 100
}

export function StatisticsView({ model }: { model: StatisticsPageModel }) {
  const {
    t,
    filters,
    paging,
    roundFilter,
    teams,
    players,
    scores,
    slotColors,
    draft,
    draftSlots,
    roundOptions,
    stats,
    playerById,
    playerName,
    teamLabel,
    exportActions,
    teamAverage,
    rankedTeams,
    teamPage,
    playerRanking,
    matchesQuery,
    playerPage,
    slotCell,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:stats.title")}
      description={t("dashboard:stats.description")}
      actions={
        <RowMenu
          actions={exportActions}
          label={t("dashboard:stats.exportAction")}
          icon={<IconDownload size={16} aria-hidden />}
          className="row-menu__export"
        />
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:stats.searchPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:common.colRound")}
            value={roundFilter}
            onChange={(round) => filters.set({ round })}
            options={roundOptions}
          />
        </ListFilters>

        <Tabs defaultValue="teams" onValueChange={() => paging.setPage(1)}>
          <TabsList>
            <TabsTrigger value="teams">{t("dashboard:stats.tabTeams")}</TabsTrigger>
            <TabsTrigger value="players">{t("dashboard:stats.tabPlayers")}</TabsTrigger>
            <TabsTrigger value="leaderboards">{t("dashboard:stats.tabLeaderboards")}</TabsTrigger>
            <TabsTrigger value="teamScores">{t("dashboard:stats.tabTeamScores")}</TabsTrigger>
            <TabsTrigger value="draft">{t("dashboard:stats.tabDraft")}</TabsTrigger>
          </TabsList>

          <TabsContent value="teams">
            <DataTable<Row>
              loading={teams.isLoading || scores.isLoading}
              error={teams.error ? String(teams.error) : null}
              rows={teamPage.items}
              emptyTitle={t("dashboard:stats.emptyTeams")}
              columns={[
                {
                  key: "position",
                  header: "#",
                  cell: (row) => String(rankedTeams.findIndex((team) => team.id === row.id) + 1),
                },
                { key: "team", header: t("dashboard:stats.colTeam"), cell: (row) => labelOf(row) },
                {
                  key: "avg",
                  header: t("dashboard:stats.colAverage"),
                  cell: (row) => {
                    const average = teamAverage(String(row.id))
                    return average == null ? "—" : formatScore(Math.round(average))
                  },
                },
                ...stats.slots.map((slot) => ({
                  key: slot,
                  header: slot,
                  cell: (row: Row) => slotCell(String(row.id), slot),
                })),
              ]}
            />
            <ListPagination
              page={teamPage.meta.page}
              limit={teamPage.meta.limit}
              total={teamPage.meta.total}
              pages={teamPage.meta.pages}
              shown={teamPage.items.length}
              onPageChange={paging.setPage}
              onLimitChange={paging.setLimit}
            />
            <Text muted>{t("dashboard:stats.teamScoresHint")}</Text>
          </TabsContent>

          <TabsContent value="players">
            <Stack spacing="loose">
            {stats.players.length > 0 ? (
              <div className="site-stats-board">
                <Panel>
                  <Panel.Header>
                    <Text style={{ fontWeight: 600 }}>{t("dashboard:stats.tabLeaderboards")}</Text>
                  </Panel.Header>
                  <Panel.Body>
                    <ol className="stats-board">
                      {stats.players
                        .filter((row) => matchesQuery(playerName(Number(row.player_id))))
                        .sort((a, b) => Number(b.average) - Number(a.average))
                        .slice(0, 8)
                        .map((row, index) => (
                          <li key={row.player_id}>
                            <span>
                              <strong>#{index + 1}</strong> {playerName(Number(row.player_id))}
                            </span>
                            <span className="stats-board__team">{teamLabel(row.team_id)}</span>
                            <strong>{formatScore(Number(row.average))}</strong>
                          </li>
                        ))}
                    </ol>
                  </Panel.Body>
                </Panel>
                <Panel>
                  <Panel.Header>
                    <Text style={{ fontWeight: 600 }}>{t("dashboard:stats.colAccuracy")}</Text>
                  </Panel.Header>
                  <Panel.Body>
                    <div className="stats-accuracy">
                      {stats.players
                        .filter((row) => matchesQuery(playerName(Number(row.player_id))))
                        .sort((a, b) => Number(b.accuracy ?? 0) - Number(a.accuracy ?? 0))
                        .slice(0, 8)
                        .map((row) => {
                          const raw = Number(row.accuracy)
                          const ratio = accuracyRatio(raw)
                          const width = Math.max(0, Math.min(100, Math.round(ratio * 100)))
                          return (
                            <div key={row.player_id} className="stats-accuracy__row">
                              <Text muted>{playerName(Number(row.player_id))}</Text>
                              <div className="stats-accuracy__track">
                                <div className="stats-accuracy__fill" style={{ width: `${width}%` }} />
                              </div>
                            </div>
                          )
                        })}
                    </div>
                  </Panel.Body>
                </Panel>
              </div>
            ) : null}
            <DataTable<Row & { id: string }>
              loading={players.isLoading || scores.isLoading}
              error={scores.error ? String(scores.error) : null}
              rows={playerPage.items}
              emptyTitle={t("dashboard:stats.emptyScores")}
              emptyDescription={t("dashboard:stats.emptyScoresHint")}
              columns={[
                { key: "position", header: "#", cell: (row) => String(playerRanking.indexOf(String(row.player_id)) + 1) },
                { key: "player", header: t("dashboard:common.colPlayer"), cell: (row) => playerName(Number(row.player_id)) },
                { key: "team", header: t("dashboard:rows.team"), cell: (row) => teamLabel(row.team_id as number | null) },
                { key: "plays", header: t("dashboard:stats.colPlays"), cell: (row) => String(row.plays) },
                { key: "average", header: t("dashboard:stats.colAverage"), cell: (row) => formatScore(Number(row.average)) },
                { key: "best", header: t("dashboard:stats.colBest"), cell: (row) => formatScore(Number(row.best)) },
                {
                  key: "accuracy",
                  header: t("dashboard:stats.colAccuracy"),
                  cell: (row) => (row.accuracy == null ? "—" : String(row.accuracy)),
                },
                {
                  key: "rank",
                  header: t("dashboard:rows.rank"),
                  cell: (row) => {
                    const player = playerById.get(String(row.player_id))
                    return (player ? rowUserRank(player) : null) ?? "—"
                  },
                },
              ]}
            />
            <ListPagination
              page={playerPage.meta.page}
              limit={playerPage.meta.limit}
              total={playerPage.meta.total}
              pages={playerPage.meta.pages}
              shown={playerPage.items.length}
              onPageChange={paging.setPage}
              onLimitChange={paging.setLimit}
            />
            </Stack>
          </TabsContent>

          <TabsContent value="leaderboards">
            <Stack spacing="loose">
              {scores.isLoading ? <LoadingState /> : null}
              {!scores.isLoading && stats.leaderboards.length === 0 ? (
                <EmptyState
                  title={t("dashboard:stats.emptyScores")}
                  description={t("dashboard:stats.emptyScoresHint")}
                />
              ) : null}
              <div className="page-grid page-grid--cards">
                {stats.leaderboards.map((board) => (
                  <Panel key={board.slot}>
                    <Panel.Header>
                      <Text style={{ fontWeight: 600 }}>{board.slot}</Text>
                    </Panel.Header>
                    <Panel.Body>
                      <ol className="stats-board">
                        {board.entries
                          .filter((entry) => matchesQuery(playerName(entry.player_id)))
                          .map((entry, index) => (
                            <li key={`${entry.player_id}-${index}`}>
                              <span>{playerName(entry.player_id)}</span>
                              <span className="stats-board__team">{teamLabel(entry.team_id)}</span>
                              <strong>{formatScore(entry.score)}</strong>
                            </li>
                          ))}
                      </ol>
                    </Panel.Body>
                  </Panel>
                ))}
              </div>
            </Stack>
          </TabsContent>

          <TabsContent value="teamScores">
            <Stack spacing="loose">
              {scores.isLoading ? <LoadingState /> : null}
              {!scores.isLoading && stats.slots.length === 0 ? (
                <EmptyState
                  title={t("dashboard:stats.emptyScores")}
                  description={t("dashboard:stats.emptyScoresHint")}
                />
              ) : null}
              <div className="page-grid page-grid--cards">
                {stats.slots.map((slot) => (
                  <Panel key={slot}>
                    <Panel.Header>
                      <Text style={{ fontWeight: 600 }}>{slot}</Text>
                    </Panel.Header>
                    <Panel.Body>
                      <ol className="stats-board">
                        {stats.teams
                          .filter((team) => team.slots[slot] && matchesQuery(teamLabel(team.team_id)))
                          .sort((a, b) => (b.slots[slot]?.average ?? 0) - (a.slots[slot]?.average ?? 0))
                          .map((team) => (
                            <li key={team.team_id}>
                              <span>{teamLabel(team.team_id)}</span>
                              <strong>{formatScore(team.slots[slot]?.average ?? 0)}</strong>
                            </li>
                          ))}
                      </ol>
                    </Panel.Body>
                  </Panel>
                ))}
              </div>
              <Text muted>{t("dashboard:stats.teamScoresHint")}</Text>
            </Stack>
          </TabsContent>

          <TabsContent value="draft">
            <DraftPoolStats
              slotColors={slotColors}
              slots={draftSlots}
              drafts={draft.data?.drafts ?? 0}
              loading={draft.isLoading}
              error={draft.error ? String(draft.error) : null}
            />
          </TabsContent>
        </Tabs>
      </Stack>
    </EditionPageChrome>
  )
}
