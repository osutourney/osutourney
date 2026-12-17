"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import {
  getSiteCompetition,
  getSiteEdition,
  listSiteEditionTeams,
} from "@/features/site/api"
import { asRows, idOf } from "@/features/site/portal-data"
import { PortalMatchSchedule } from "@/features/site/portal-match-schedule"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { asRecord } from "@/lib/format-record"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { groupByDate, UNSCHEDULED } from "@/lib/group-by-date"
import {
  editionModules,
  isPortalRouteEnabled,
} from "@/lib/edition-portal-theme"
import { formatInTimezone, resolveTournamentTimezone } from "@/lib/tournament-timezone"
import "@/components/list-row.css"
import "@/features/site/portal-cards.css"

function lobbyWhen(row: Record<string, unknown>): string | null {
  const raw =
    row.scheduledAt ?? row.scheduled_at ?? row.startsAt ?? row.starts_at ?? row.startAt ?? row.time
  return raw != null ? String(raw) : null
}

function lobbyMapCover(row: Record<string, unknown>): string {
  const meta =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {}
  const beatmap =
    row.beatmap && typeof row.beatmap === "object" && !Array.isArray(row.beatmap)
      ? (row.beatmap as Record<string, unknown>)
      : {}
  return String(
    row.coverUrl ??
      row.cover_url ??
      row.mapCover ??
      meta.coverUrl ??
      beatmap.coverUrl ??
      beatmap.cover_url ??
      "",
  ).trim()
}

function lobbyMapLabel(row: Record<string, unknown>): string {
  const beatmap =
    row.beatmap && typeof row.beatmap === "object" && !Array.isArray(row.beatmap)
      ? (row.beatmap as Record<string, unknown>)
      : {}
  return String(
    row.mapName ??
      row.map_name ??
      row.currentMap ??
      beatmap.title ??
      beatmap.name ??
      row.slot ??
      "",
  ).trim()
}

function lobbyRosterNames(row: Record<string, unknown>): string[] {
  const raw = row.roster ?? row.players ?? row.participants ?? row.users
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      if (typeof item === "string") return item
      if (!item || typeof item !== "object") return ""
      const rec = item as Record<string, unknown>
      return String(rec.username ?? rec.name ?? rec.osuUsername ?? rec.displayName ?? "").trim()
    })
    .filter(Boolean)
}

function lobbyRoomHref(row: Record<string, unknown>): string | null {
  const raw = row.externalId ?? row.external_id ?? row.mpLink ?? row.mp_link ?? row.roomUrl
  const value = raw == null ? "" : String(raw).trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  if (/^\d+$/.test(value)) return `https://osu.ppy.sh/mp/${value}`
  return null
}

export function PublicCompetitionList({
  lng,
  tournamentId,
  editionId,
  resource,
  initialEdition,
  initialRows,
  titleOverride,
  descriptionOverride,
  emptyOverride,
}: {
  lng: string
  tournamentId: string
  editionId: string
  resource: "lobbies" | "matches"
  initialEdition?: Record<string, unknown> | null
  initialRows?: unknown
  titleOverride?: string
  descriptionOverride?: string
  emptyOverride?: string
}) {
  const { t } = useSiteI18n(lng)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`

  // Live scores / lobby status: the rows refetch whenever the edition room emits.
  useEditionRealtime(editionId, ["site-matches", "site-lobbies", "site-rounds"], ["match", "lobby"])

  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const modules = editionModules(edition.data ?? initialEdition ?? {})
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialRows != null
  const rowsQuery = useQuery({
    queryKey: [`site-${resource}`, editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      getSiteCompetition(
        editionId,
        resource,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
    initialData: useInitial ? initialRows : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(rowsQuery.data, paging.limit), [rowsQuery.data, paging.limit])
  const teamIds = useMemo(() => {
    const ids = new Set<string>()
    for (const row of page.items) {
      const home = idOf(row.home_team_id ?? row.homeTeamId)
      const away = idOf(row.away_team_id ?? row.awayTeamId)
      if (home) ids.add(home)
      if (away) ids.add(away)
    }
    return [...ids].join(",")
  }, [page.items])
  // Matches only carry team ids; resolve names/logos for the cards on this page.
  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId, teamIds],
    queryFn: () => listSiteEditionTeams(editionId, { ids: teamIds }),
    enabled: resource === "matches" && teamIds.length > 0,
  })
  const roundsQuery = useQuery({
    queryKey: ["site-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId, "rounds"),
    enabled: resource === "matches",
  })

  const rows = page.items
  const title =
    titleOverride ??
    (resource === "lobbies" ? t("edition.lobbies") : t("edition.matches"))
  const description =
    descriptionOverride ??
    (resource === "lobbies" ? t("edition.lobbiesDescription") : t("edition.matchesDescription"))
  const empty =
    emptyOverride ??
    (resource === "lobbies" ? t("edition.lobbiesEmpty") : t("edition.matchesEmpty"))

  const timeZone = resolveTournamentTimezone(
    undefined,
    asRecord(edition.data?.settings),
  )

  const lobbyGroups = useMemo(() => {
    if (resource !== "lobbies") return []
    const sorted = [...rows].sort((a, b) => {
      const ta = lobbyWhen(a)
      const tb = lobbyWhen(b)
      if (!ta && !tb) return 0
      if (!ta) return 1
      if (!tb) return -1
      return new Date(ta).getTime() - new Date(tb).getTime()
    })
    return groupByDate(sorted, (row) => lobbyWhen(row), timeZone)
  }, [resource, rows, timeZone])

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const isLoadingRows = rowsQuery.isLoading && !rowsQuery.data
  const dayLabel = (date: Date | null) =>
    date
      ? formatInTimezone(date, timeZone, { dateStyle: "full" }, lng)
      : t("edition.scheduleTimeTbd")

  return (
    <Stack spacing="loose">
      <PageHeader
        title={title}
        description={`${description} · ${String(edition.data?.name ?? "")}`}
        actions={
          <Toolbar>
            <Button size="sm" variant="outline" render={<Link href={base} />}>
              {t("edition.portal")}
            </Button>
            {isPortalRouteEnabled("brackets", modules) ? (
              <Button size="sm" variant="ghost" render={<Link href={`${base}/brackets`} />}>
                {t("edition.brackets")}
              </Button>
            ) : null}
            {isPortalRouteEnabled(resource === "lobbies" ? "matches" : "lobbies", modules) ? (
              <Button
                size="sm"
                variant="ghost"
                render={
                  <Link
                    href={`${base}/${resource === "lobbies" ? "matches" : "lobbies"}`}
                  />
                }
              >
                {resource === "lobbies" ? t("edition.matches") : t("edition.lobbies")}
              </Button>
            ) : null}
          </Toolbar>
        }
      />
      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("common.search")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />
      {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
      {resource === "matches" ? (
        isLoadingRows ? (
          <LoadingState>{t("common.loading")}</LoadingState>
        ) : rows.length === 0 ? (
          <EmptyState title={empty} />
        ) : (
          <PortalMatchSchedule
            lng={lng}
            baseHref={base}
            matches={rows}
            teams={asRows(teamsQuery.data)}
            rounds={asRows(roundsQuery.data)}
            editionSettings={edition.data?.settings}
            timeZone={timeZone}
          />
        )
      ) : isLoadingRows ? (
        <LoadingState>{t("common.loading")}</LoadingState>
      ) : rows.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <Stack spacing="loose">
          {lobbyGroups.map((group) => (
            <section key={group.key} className="list-group">
              <Text className="list-group__title" style={{ fontWeight: 600 }}>
                {group.key === UNSCHEDULED ? dayLabel(null) : dayLabel(group.date)}
              </Text>
              <div className="portal-lobby-grid">
                {group.rows.map((row) => {
                  const id = idOf(row.id)
                  const when = lobbyWhen(row)
                  const cover = lobbyMapCover(row)
                  const mapLabel = lobbyMapLabel(row)
                  const roster = lobbyRosterNames(row)
                  const roomHref = lobbyRoomHref(row)
                  return (
                    <article key={id || labelOf(row)} className="portal-lobby-card">
                      <div className="portal-lobby-card__head">
                        <Text style={{ fontWeight: 700 }}>{labelOf(row, t("common.lobby"))}</Text>
                        {row.status ? (
                          <StatusChip kind="lobby" status={String(row.status)} />
                        ) : null}
                      </div>
                      {cover ? (
                        <img className="portal-lobby-card__map" src={cover} alt="" loading="lazy" />
                      ) : (
                        <div className="portal-lobby-card__map" aria-hidden />
                      )}
                      {mapLabel ? <Text>{mapLabel}</Text> : null}
                      <Text muted>
                        {when
                          ? formatInTimezone(when, timeZone, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }, lng)
                          : t("edition.scheduleTimeTbd")}
                      </Text>
                      {roster.length > 0 ? (
                        <div className="portal-lobby-card__roster">
                          {roster.map((name) => (
                            <span key={name} className="portal-lobby-card__person">
                              {name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {roomHref ? (
                        <Button
                          size="sm"
                          render={<a href={roomHref} target="_blank" rel="noreferrer" />}
                        >
                          {t("edition.lobbyOpenRoom")}
                        </Button>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </Stack>
      )}
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={rows.length}
        disabled={rowsQuery.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
