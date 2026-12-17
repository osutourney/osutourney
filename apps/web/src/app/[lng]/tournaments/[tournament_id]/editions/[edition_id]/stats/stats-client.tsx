"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { isApiError } from "@osutourney/api-client"
import { useQuery } from "@tanstack/react-query"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useMemo } from "react"
import {
  getSiteStatsBundle,
  getSiteStatsH2H,
  type SiteStatsMvp,
  type SiteStatsRound,
} from "@/features/site/api"
import { CatalogSearch } from "@/components/catalog-search"
import { DataTable } from "@/components/data-table"
import { ListPagination } from "@/components/list-pagination"
import { slicePaged } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { EntitySelect } from "@/components/entity-select"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { formatAccuracy } from "@/lib/format-accuracy"
import "@/components/shells/portal-modules.css"
import "@/features/site/portal-cards.css"

function asRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[]
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>
    for (const key of ["items", "rows", "players", "teams", "picks", "leaderboard", "maps"]) {
      if (Array.isArray(record[key])) return record[key] as Record<string, unknown>[]
    }
  }
  return []
}

function overviewStats(data: unknown): Array<{ label: string; value: string }> {
  if (!data || typeof data !== "object") return []
  const record = data as Record<string, unknown>
  return [
    "matches",
    "players",
    "teams",
    "lobbies",
    "rounds",
    "avg_accuracy",
    "avgAccuracy",
    "total_score",
    "totalScore",
  ]
    .filter((key) => record[key] != null)
    .map((key) => ({ label: key, value: String(record[key]) }))
}

/** A 404 means the selected round is private (or gone) for this viewer: do not retry it. */
const is404 = (error: unknown) => isApiError(error) && error.status === 404
const retryUnlessNotFound = (count: number, error: unknown) => !is404(error) && count < 2

export function EditionStatsClient({
  editionId,
  initialRounds,
  initialOverview,
  initialLeaderboard,
  initialPicks,
  initialMvp,
}: {
  editionId: string
  initialRounds?: SiteStatsRound[] | null
  initialOverview?: Record<string, unknown> | null
  initialLeaderboard?: unknown
  initialPicks?: unknown
  initialMvp?: SiteStatsMvp | null
}) {
  const { t } = useSiteI18n()
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const tab = searchParams.get("tab") ?? "overview"
  const paging = useListPage()
  const roundId = searchParams.get("round") ?? ""
  const teamA = searchParams.get("a") ?? ""
  const teamB = searchParams.get("b") ?? ""
  const teamALabel = searchParams.get("aLabel") ?? teamA
  const teamBLabel = searchParams.get("bLabel") ?? teamB

  function patchQuery(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key)
      else next.set(key, value)
    }
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname)
  }

  // Scores and MVPs change while matches are played.
  useEditionRealtime(
    editionId,
    ["site-stats-bundle", "site-stats", "site-stats-leaderboard", "site-stats-picks", "site-mvp"],
    ["match", "round", "score"],
  )

  const bundle = useQuery({
    queryKey: ["site-stats-bundle", editionId, roundId],
    queryFn: () => getSiteStatsBundle(editionId, roundId || undefined),
    initialData:
      !roundId && (initialRounds || initialOverview || initialLeaderboard || initialPicks || initialMvp)
        ? {
            edition_id: Number(editionId) || 0,
            round_id: null,
            rounds: initialRounds ?? [],
            overview: initialOverview ?? {},
            leaderboard: initialLeaderboard ?? [],
            picks: initialPicks ?? [],
            mvp: initialMvp ?? { rounds: [] },
          }
        : undefined,
    retry: retryUnlessNotFound,
  })

  const h2h = useQuery({
    queryKey: ["site-stats-h2h", teamA, teamB],
    queryFn: () => getSiteStatsH2H({ teamA, teamB }),
    enabled: Boolean(teamA && teamB),
  })

  const leaderboardRows = useMemo(() => asRows(bundle.data?.leaderboard), [bundle.data?.leaderboard])
  const pickRows = useMemo(() => asRows(bundle.data?.picks), [bundle.data?.picks])
  const stats = overviewStats(bundle.data?.overview)
  const playerRows = useMemo(
    () =>
      leaderboardRows.filter((row) => {
        const kind = String(row.kind ?? row.type ?? "player").toLowerCase()
        return kind.includes("player") || row.user_id != null || row.osu_id != null
      }),
    [leaderboardRows],
  )
  const teamRows = useMemo(
    () =>
      leaderboardRows.filter((row) => {
        const kind = String(row.kind ?? row.type ?? "").toLowerCase()
        return kind.includes("team") || (row.team_id != null && row.user_id == null)
      }),
    [leaderboardRows],
  )
  const teamSource = teamRows.length ? teamRows : leaderboardRows
  const playerSource = playerRows.length ? playerRows : leaderboardRows
  const teamPage = useMemo(() => slicePaged(teamSource, paging.page, paging.limit), [teamSource, paging.page, paging.limit])
  const playerPage = useMemo(() => slicePaged(playerSource, paging.page, paging.limit), [playerSource, paging.page, paging.limit])
  const allRounds = useMemo(
    () => (Array.isArray(bundle.data?.rounds) ? (bundle.data.rounds as SiteStatsRound[]) : []),
    [bundle.data?.rounds],
  )
  const visibleRounds = useMemo(() => allRounds.filter((round) => round.visible === true), [allRounds])
  const isPrivate = (round: SiteStatsRound) => round.statsVisibility === "private"
  const roundsLoaded = bundle.isSuccess || Array.isArray(bundle.data?.rounds)
  const noVisibleRounds = roundsLoaded && visibleRounds.length === 0
  const selectedRound = roundId
    ? (allRounds.find((round) => String(round.id) === roundId) ?? null)
    : null
  // Private round picked by URL / a viewer without access: the API answers 404.
  const roundUnavailable =
    Boolean(roundId) &&
    (is404(bundle.error) ||
      (roundsLoaded &&
        !bundle.isFetching &&
        !visibleRounds.some((round) => String(round.id) === roundId)))
  const mvpRounds = useMemo(
    () => (Array.isArray(bundle.data?.mvp?.rounds) ? bundle.data.mvp.rounds : []),
    [bundle.data?.mvp],
  )

  const mapRows = useMemo(
    () =>
      pickRows.filter((row) => {
        const slot = row.slot ?? row.beatmap_id ?? row.beatmapId
        return slot != null || row.map_id != null
      }),
    [pickRows],
  )
  const mapSource = mapRows.length ? mapRows : pickRows
  const mapPage = useMemo(() => slicePaged(mapSource, paging.page, paging.limit), [mapSource, paging.page, paging.limit])
  const pickPage = useMemo(() => slicePaged(pickRows, paging.page, paging.limit), [pickRows, paging.page, paging.limit])

  return (
    <Stack spacing="loose" className="site-stats-shell">
      <PageHeader
        title={t("edition.stats")}
        description={t("edition.statsDescription")}
        actions={
          <Toolbar className="site-stats-toolbar">
            <EntitySelect
              value={roundId}
              onValueChange={(next) => patchQuery({ round: next || null })}
              options={[
                { value: "", label: t("edition.allRounds") },
                ...visibleRounds.map((round) => ({
                  value: String(round.id),
                  label: isPrivate(round)
                    ? `${labelOf(round)} · ${t("edition.privateChip")}`
                    : labelOf(round),
                })),
              ]}
            />
            {selectedRound && isPrivate(selectedRound) ? (
              <StatusChip
                kind="generic"
                status="private"
                label={t("edition.privateChip")}
                className="site-stats-round-chip"
              />
            ) : null}
          </Toolbar>
        }
      />
      {noVisibleRounds ? (
        <EmptyState
          title={t("edition.statsEmptyTitle")}
          description={t("edition.statsEmptyHint")}
        />
      ) : roundUnavailable ? (
        <EmptyState
          title={t("edition.statsRoundUnavailable")}
          description={t("edition.statsRoundUnavailableHint")}
        >
          <Button size="sm" onClick={() => patchQuery({ round: null })}>
            {t("edition.allRounds")}
          </Button>
        </EmptyState>
      ) : (
        <>
      {bundle.isLoading ? <LoadingState /> : null}
      {bundle.error && !is404(bundle.error) ? (
        <Text className="toast--error">{t("edition.failedStats")}</Text>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          paging.setPage(1)
          patchQuery({ tab: value === "overview" ? null : value })
        }}
      >
        <TabsList>
          <TabsTrigger value="overview">{t("edition.overview")}</TabsTrigger>
          <TabsTrigger value="teams">{t("edition.teams")}</TabsTrigger>
          <TabsTrigger value="players">{t("edition.players")}</TabsTrigger>
          <TabsTrigger value="mvp">{t("edition.mvp")}</TabsTrigger>
          <TabsTrigger value="maps">{t("edition.maps")}</TabsTrigger>
          <TabsTrigger value="picks">{t("edition.picks")}</TabsTrigger>
          <TabsTrigger value="h2h">{t("edition.h2h")}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <Stack spacing="loose">
            {stats.length ? (
              <div className="site-stats-kv">
                {stats.map((item) => (
                  <Panel key={item.label} variant="glass" tight>
                    <Stat label={item.label} value={item.value} size="sm" />
                  </Panel>
                ))}
              </div>
            ) : (
              <EmptyState title={t("common.empty")} />
            )}
            {leaderboardRows.length > 0 ? (
              <div className="site-stats-board">
                <Panel variant="glass">
                  <Panel.Header>
                    <Text style={{ fontWeight: 600 }}>{t("edition.statsLeaderboard")}</Text>
                  </Panel.Header>
                  <Panel.Body>
                    <ol className="site-stats-leaderboard">
                      {(playerRows.length ? playerRows : leaderboardRows).slice(0, 8).map((row, index) => {
                        const accuracy = Number(row.accuracy ?? row.avg_accuracy ?? row.avgAccuracy)
                        const score = row.score ?? row.points ?? row.sumScore ?? row.avgScore
                        return (
                          <li key={String(row.player_id ?? row.id ?? index)} className="site-stats-leaderboard__row">
                            <span className="site-stats-leaderboard__rank">{index + 1}</span>
                            <span>{labelOf(row)}</span>
                            <span>{score == null ? "—" : String(score)}</span>
                            <span>{Number.isFinite(accuracy) ? formatAccuracy(accuracy) : "—"}</span>
                          </li>
                        )
                      })}
                    </ol>
                  </Panel.Body>
                </Panel>
                <Panel variant="glass">
                  <Panel.Header>
                    <Text style={{ fontWeight: 600 }}>{t("edition.accuracy")}</Text>
                  </Panel.Header>
                  <Panel.Body>
                    <div className="site-stats-accuracy">
                      {(playerRows.length ? playerRows : leaderboardRows).slice(0, 8).map((row, index) => {
                        const raw = Number(row.accuracy ?? row.avg_accuracy ?? row.avgAccuracy)
                        const ratio = !Number.isFinite(raw) ? 0 : raw <= 1 ? raw : raw / 100
                        const width = Math.max(0, Math.min(100, Math.round(ratio * 100)))
                        return (
                          <div key={String(row.player_id ?? row.id ?? index)} className="site-stats-accuracy__row">
                            <Text muted>{labelOf(row)}</Text>
                            <div className="site-stats-accuracy__track">
                              <div className="site-stats-accuracy__fill" style={{ width: `${width}%` }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </Panel.Body>
                </Panel>
              </div>
            ) : null}
            <DataTable
              wrapClassName="site-stats-table"
              loading={bundle.isLoading}
              rows={pickRows.slice(0, 12)}
              emptyTitle={t("common.empty")}
              columns={[
                {
                  key: "map",
                  header: t("edition.mapSlot"),
                  cell: (row) => String(row.slot ?? row.name ?? labelOf(row)),
                },
                {
                  key: "picks",
                  header: t("edition.picksCol"),
                  cell: (row) => String(row.picks ?? row.timesPicked ?? row.count ?? "—"),
                },
                {
                  key: "bans",
                  header: t("edition.bansCol"),
                  cell: (row) => String(row.bans ?? row.timesBanned ?? "—"),
                },
              ]}
            />
          </Stack>
        </TabsContent>

        <TabsContent value="teams">
          <DataTable
            wrapClassName="site-stats-table"
            loading={bundle.isLoading}
            rows={teamPage.items}
            emptyTitle={t("common.empty")}
            columns={[
              { key: "name", header: t("edition.teams"), cell: (row) => labelOf(row) },
              {
                key: "score",
                header: t("edition.score"),
                cell: (row) => String(row.score ?? row.points ?? row.sumScore ?? "—"),
              },
              {
                key: "rank",
                header: t("edition.seedRank"),
                cell: (row) => String(row.rank ?? row.seed ?? row.roundSeed ?? "—"),
              },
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
        </TabsContent>

        <TabsContent value="players">
          <DataTable
            wrapClassName="site-stats-table"
            loading={bundle.isLoading}
            rows={playerPage.items}
            emptyTitle={t("common.empty")}
            columns={[
              { key: "name", header: t("edition.players"), cell: (row) => labelOf(row) },
              {
                key: "score",
                header: t("edition.score"),
                cell: (row) => String(row.score ?? row.points ?? row.sumScore ?? "—"),
              },
              {
                key: "accuracy",
                header: t("edition.accuracy"),
                cell: (row) => String(row.accuracy ?? row.avg_accuracy ?? "—"),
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
        </TabsContent>

        <TabsContent value="mvp">
          <Stack spacing="loose">
            <Text muted>{t("edition.mvpFormula")}</Text>
            {bundle.isLoading ? <LoadingState /> : null}
            {bundle.error && !is404(bundle.error) ? (
              <Text className="toast--error">{t("edition.failedStats")}</Text>
            ) : null}
            {!bundle.isLoading && !bundle.error && mvpRounds.length === 0 ? (
              <EmptyState title={t("edition.mvpEmpty")} />
            ) : null}
            {mvpRounds.map((round) => (
              <Panel key={String(round.round_id)} variant="glass">
                <Panel.Header>
                  <Text style={{ fontWeight: 600 }}>
                    {round.round_name ?? t("common.round")}
                    {round.week_label ? ` · ${round.week_label}` : ""}
                  </Text>
                  {round.stats_visibility === "private" ? (
                    <StatusChip
                      kind="generic"
                      status="private"
                      label={t("edition.privateChip")}
                      className="site-stats-round-chip"
                    />
                  ) : null}
                </Panel.Header>
                <Panel.Body>
                  <DataTable
                    wrapClassName="site-stats-table"
                    rows={slicePaged(
                      (round.standings as unknown as Record<string, unknown>[]) ?? [],
                      paging.page,
                      paging.limit,
                    ).items}
                    emptyTitle={t("edition.mvpEmpty")}
                    columns={[
                      { key: "rank", header: "#", cell: (row) => String(row.rank ?? "—") },
                      {
                        key: "player",
                        header: t("edition.players"),
                        cell: (row) => String(row.username ?? `#${String(row.player_id)}`),
                      },
                      {
                        key: "team",
                        header: t("edition.teams"),
                        cell: (row) => String(row.team_name ?? "—"),
                      },
                      {
                        key: "avg",
                        header: t("edition.mvpAvgScore"),
                        cell: (row) =>
                          typeof row.avgScore === "number"
                            ? Math.round(row.avgScore).toLocaleString()
                            : "—",
                      },
                      {
                        key: "accuracy",
                        header: t("edition.accuracy"),
                        cell: (row) =>
                          typeof row.accuracy === "number" ? formatAccuracy(row.accuracy) : "—",
                      },
                      {
                        key: "maps",
                        header: t("edition.mvpMaps"),
                        cell: (row) => String(row.mapsPlayed ?? "—"),
                      },
                    ]}
                  />
                </Panel.Body>
              </Panel>
            ))}
          </Stack>
        </TabsContent>

        <TabsContent value="maps">
          <DataTable
            wrapClassName="site-stats-table"
            loading={bundle.isLoading}
            rows={mapPage.items}
            emptyTitle={t("common.empty")}
            columns={[
              {
                key: "map",
                header: t("edition.mapSlot"),
                cell: (row) => String(row.slot ?? row.name ?? labelOf(row)),
              },
              {
                key: "picks",
                header: t("edition.picksCol"),
                cell: (row) => String(row.picks ?? row.timesPicked ?? row.count ?? "—"),
              },
              {
                key: "bans",
                header: t("edition.bansCol"),
                cell: (row) => String(row.bans ?? row.timesBanned ?? "—"),
              },
              {
                key: "rate",
                header: t("edition.pickRate"),
                cell: (row) => String(row.pickRate ?? row.pick_rate ?? "—"),
              },
            ]}
          />
          <ListPagination
            page={mapPage.meta.page}
            limit={mapPage.meta.limit}
            total={mapPage.meta.total}
            pages={mapPage.meta.pages}
            shown={mapPage.items.length}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </TabsContent>

        <TabsContent value="picks">
          <DataTable
            wrapClassName="site-stats-table"
            loading={bundle.isLoading}
            rows={pickPage.items}
            emptyTitle={t("common.empty")}
            columns={[
              {
                key: "map",
                header: t("edition.mapSlot"),
                cell: (row) => String(row.slot ?? row.name ?? labelOf(row)),
              },
              {
                key: "picks",
                header: t("edition.picksCol"),
                cell: (row) => String(row.picks ?? row.timesPicked ?? row.count ?? "—"),
              },
              {
                key: "bans",
                header: t("edition.bansCol"),
                cell: (row) => String(row.bans ?? row.timesBanned ?? "—"),
              },
              {
                key: "rate",
                header: t("edition.pickRate"),
                cell: (row) => String(row.pickRate ?? row.pick_rate ?? "—"),
              },
            ]}
          />
          <ListPagination
            page={pickPage.meta.page}
            limit={pickPage.meta.limit}
            total={pickPage.meta.total}
            pages={pickPage.meta.pages}
            shown={pickPage.items.length}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </TabsContent>

        <TabsContent value="h2h">
          <Stack spacing="loose">
            <div className="page-grid page-grid--cards">
              <CatalogSearch
                resource="teams"
                placeholder={t("edition.teamA")}
                valueLabel={teamALabel || undefined}
                onSelect={(item) =>
                  patchQuery({
                    a: item.id,
                    aLabel: String(item.label ?? item.name ?? item.id),
                  })
                }
              />
              <CatalogSearch
                resource="teams"
                placeholder={t("edition.teamB")}
                valueLabel={teamBLabel || undefined}
                onSelect={(item) =>
                  patchQuery({
                    b: item.id,
                    bLabel: String(item.label ?? item.name ?? item.id),
                  })
                }
              />
            </div>
            {!teamA || !teamB ? (
              <EmptyState
                title={t("edition.pickTwoTeams")}
                description={t("edition.pickTwoTeamsHint")}
              />
            ) : h2h.isLoading ? (
              <LoadingState />
            ) : (
              <DataTable
                wrapClassName="site-stats-table"
                rows={asRows(h2h.data)}
                emptyTitle={t("common.empty")}
                columns={[
                  {
                    key: "match",
                    header: t("common.match"),
                    cell: (row) => labelOf(row, t("common.match")),
                  },
                  {
                    key: "score",
                    header: "Score",
                    cell: (row) => String(row.scoreline ?? row.score ?? "—"),
                  },
                  {
                    key: "winner",
                    header: "Winner",
                    cell: (row) => String(row.winnerName ?? row.winner_team_id ?? "—"),
                  },
                ]}
              />
            )}
          </Stack>
        </TabsContent>
      </Tabs>
        </>
      )}
    </Stack>
  )
}
