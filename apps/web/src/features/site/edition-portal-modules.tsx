"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Stack,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { ListRow } from "@/components/list-row"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { PortalMappoolSection } from "@/features/mappool/portal-mappool"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import {
  getSiteEdition,
  listSiteEditionMappools,
  listSiteEditionPlayers,
  listSiteEditionStaff,
  listSiteEditionTeams,
} from "@/features/site/api"
import {
  idOf,
  indexById,
  playerAvatar,
  playerCountry,
  playerName,
  playerOsuId,
  playerRankLabel,
  teamLogo,
  teamName,
  asRows,
} from "@/features/site/portal-data"
import { PortalStaffGroups } from "@/features/site/portal-staff-groups"
import { PortalTeamCard } from "@/features/site/portal-team-card"
import { PortalAvatar, PortalTeamMark } from "@/features/site/portal-team-mark"
import "@/components/list-row.css"
import "@/components/shells/portal-modules.css"
import "./portal-cards.css"

function PortalModuleChrome({
  lng,
  tournamentId,
  editionId,
  title,
  description,
}: {
  lng: string
  tournamentId: string
  editionId: string
  title: string
  description?: string
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  return (
    <PageHeader
      title={title}
      description={description}
      actions={
        <Button size="sm" variant="outline" render={<Link href={base} />}>
          {t("edition.portal")}
        </Button>
      }
    />
  )
}

export function PortalTeamsClient({
  lng,
  tournamentId,
  editionId,
  initialRows,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialRows?: unknown
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialRows != null
  const rowsQuery = useQuery({
    queryKey: ["site-teams", editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      listSiteEditionTeams(
        editionId,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
    initialData: useInitial ? initialRows : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(rowsQuery.data, paging.limit), [rowsQuery.data, paging.limit])
  const teamIds = page.items.map((row) => String(row.id ?? "")).filter(Boolean).join(",")
  const playersQuery = useQuery({
    queryKey: ["site-players", editionId, teamIds],
    enabled: teamIds.length > 0,
    queryFn: () => listSiteEditionPlayers(editionId, { team_ids: teamIds }),
  })

  const teams = page.items
  const players = asRows(playersQuery.data)
  const filtered = teams

  const playersByTeam = useMemo(() => {
    const map = new Map<string, Record<string, unknown>[]>()
    for (const row of players) {
      const teamId = row.team_id ? String(row.team_id) : ""
      if (!teamId) continue
      const list = map.get(teamId) ?? []
      list.push(row)
      map.set(teamId, list)
    }
    return map
  }, [players])

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const editionName = String(edition.data?.name ?? "")
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/teams`
  const playerBase = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/players`

  return (
    <Stack spacing="loose">
      <PortalModuleChrome
        lng={lng}
        tournamentId={tournamentId}
        editionId={editionId}
        title={t("edition.teams")}
        description={editionName}
      />
      {!rowsQuery.isLoading && teams.length === 0 ? (
        <EmptyState title={t("edition.teams")} description={t("edition.teamsEmpty")} />
      ) : (
        <>
          <ListFilters
            search={filters.values.q}
            onSearchChange={(q) => filters.set({ q })}
            searchPlaceholder={t("common.search")}
            activeCount={filters.activeCount}
            onClear={filters.clear}
          />
          {page.meta.total > 0 ? <ListCount shown={filtered.length} total={page.meta.total} /> : null}
          <div className="portal-modules__grid portal-modules__grid--cards">
            {filtered.map((team) => {
              const id = String(team.id ?? "")
              const roster = playersByTeam.get(id) ?? []
              return (
                <PortalTeamCard
                  key={id || labelOf(team)}
                  lng={lng}
                  team={team}
                  roster={roster}
                  href={`${base}/${id}`}
                  playerBase={playerBase}
                />
              )
            })}
          </div>
          <ListPagination
            page={page.meta.page}
            limit={page.meta.limit}
            total={page.meta.total}
            pages={page.meta.pages}
            shown={filtered.length}
            disabled={rowsQuery.isFetching}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </>
      )}
    </Stack>
  )
}

export function PortalPlayersClient({
  lng,
  tournamentId,
  editionId,
  initialRows,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialRows?: unknown
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialRows != null
  const rowsQuery = useQuery({
    queryKey: ["site-players", editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      listSiteEditionPlayers(
        editionId,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
    initialData: useInitial ? initialRows : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(rowsQuery.data, paging.limit), [rowsQuery.data, paging.limit])
  const teamIds = [...new Set(page.items.map((row) => idOf(row.team_id)).filter(Boolean))].join(",")
  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId, teamIds],
    enabled: teamIds.length > 0,
    queryFn: () => listSiteEditionTeams(editionId, { ids: teamIds }),
  })
  const rows = page.items
  const teamsById = useMemo(() => indexById(asRows(teamsQuery.data)), [teamsQuery.data])
  const filtered = rows

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const editionName = String(edition.data?.name ?? "")
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/players`

  return (
    <Stack spacing="loose">
      <PortalModuleChrome
        lng={lng}
        tournamentId={tournamentId}
        editionId={editionId}
        title={t("edition.players")}
        description={editionName}
      />
      {!rowsQuery.isLoading && rows.length === 0 ? (
        <EmptyState title={t("edition.players")} description={t("edition.playersEmpty")} />
      ) : (
        <>
          <ListFilters
            search={filters.values.q}
            onSearchChange={(q) => filters.set({ q })}
            searchPlaceholder={t("common.search")}
            activeCount={filters.activeCount}
            onClear={filters.clear}
          />
          {page.meta.total > 0 ? <ListCount shown={filtered.length} total={page.meta.total} /> : null}
          <div className="list-stack">
            {filtered.map((row) => {
              const id = idOf(row.id)
              const name = playerName(row)
              const teamId = idOf(row.team_id)
              const team = teamId ? teamsById.get(teamId) : undefined
              const teamLabel = teamId ? teamName(team, teamId) : ""
              const country = playerCountry(row)
              const rank = playerRankLabel(row)
              const osuId = playerOsuId(row)
              return (
                <ListRow
                  key={id || name}
                  lead={<PortalAvatar name={name} src={playerAvatar(row)} />}
                  title={
                    id ? (
                      <Link href={`${base}/${id}`} className="portal-person__name">
                        {name}
                      </Link>
                    ) : (
                      name
                    )
                  }
                  caption={rank ?? undefined}
                  meta={
                    <>
                      {country ? (
                        <span className="match-meta-chip match-meta-chip--muted">{country}</span>
                      ) : null}
                      {teamLabel ? (
                        <span className="list-row__meta-item">
                          <PortalTeamMark name={teamLabel} logo={teamLogo(team)} />
                        </span>
                      ) : null}
                      {osuId ? (
                        <a
                          className="match-meta-chip match-meta-chip--link"
                          href={`https://osu.ppy.sh/users/${osuId}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t("edition.openOsu")}
                        </a>
                      ) : null}
                    </>
                  }
                  status={
                    <>
                      {row.isReserve ? (
                        <StatusChip kind="player" status="pending" label={t("edition.teamReserve")} />
                      ) : null}
                      {row.status ? <StatusChip kind="player" status={String(row.status)} /> : null}
                    </>
                  }
                />
              )
            })}
          </div>
          <ListPagination
            page={page.meta.page}
            limit={page.meta.limit}
            total={page.meta.total}
            pages={page.meta.pages}
            shown={filtered.length}
            disabled={rowsQuery.isFetching}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </>
      )}
    </Stack>
  )
}

export function PortalStaffClient({
  lng,
  tournamentId,
  editionId,
  initialRows,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialRows?: unknown
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialRows != null
  const rowsQuery = useQuery({
    queryKey: ["site-staff", editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      listSiteEditionStaff(
        editionId,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
    initialData: useInitial ? initialRows : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(rowsQuery.data, paging.limit), [rowsQuery.data, paging.limit])
  const rows = page.items

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  return (
    <Stack spacing="loose">
      <PortalModuleChrome
        lng={lng}
        tournamentId={tournamentId}
        editionId={editionId}
        title={t("dashboard:nav.staff")}
        description={String(edition.data?.name ?? "")}
      />
      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("common.search")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />
      {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
      {!rowsQuery.isLoading && rows.length === 0 ? (
        <EmptyState title={t("dashboard:nav.staff")} description={t("edition.staffEmpty")} />
      ) : (
        <PortalStaffGroups lng={lng} staff={rows} />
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

export function PortalMappoolsClient({
  lng,
  tournamentId,
  editionId,
  initialRows,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialRows?: unknown
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialRows != null
  const rowsQuery = useQuery({
    queryKey: ["site-mappools", editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      listSiteEditionMappools(editionId, withPageParams({ q: filters.values.q }, paging.page, paging.limit)),
    initialData: useInitial ? initialRows : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(rowsQuery.data, paging.limit), [rowsQuery.data, paging.limit])
  const rows = page.items
  const slotColors = resolveSlotColors(readEditionSettings(edition.data?.settings))

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  return (
    <Stack spacing="loose">
      <PortalModuleChrome
        lng={lng}
        tournamentId={tournamentId}
        editionId={editionId}
        title={t("dashboard:nav.mappools")}
        description={String(edition.data?.name ?? "")}
      />
      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("common.search")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />
      {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
      {!rowsQuery.isLoading && rows.length === 0 ? (
        <EmptyState title={t("dashboard:nav.mappools")} description={t("edition.mappoolsEmpty")} />
      ) : (
        <Stack spacing="loose" className="portal-modules__mappools">
          {rows.map((row, index) => (
            <PortalMappoolSection
              key={String(row.id)}
              pool={row}
              lng={lng}
              slotColors={slotColors}
              defaultOpen={index === 0}
              detailHref={`/${lng}/tournaments/${tournamentId}/editions/${editionId}/mappools/${String(row.id)}`}
            />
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
