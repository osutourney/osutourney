"use client"

import { Button, EmptyState, LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionSummaryCard } from "@/components/edition-summary-card"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { listMyTeams, type MyTeamCard } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { CreateWorkspaceDialog } from "@/features/sheets/create-workspace-dialog"
import { ensureEditionTeamWorkspace, listMyWorkspaces } from "@/features/sheets/api"
import { editionFactChips } from "@/lib/edition-card"
import { formatDate } from "@/lib/format-date"
import { filterIndependentWorkspaces } from "@/lib/my-teams-filters"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import type { WorkspaceRow } from "@/lib/workspace-rows"
import { sheetIdFromEnsureResult, workspaceSheetHref } from "@/lib/workspace-rows"

const FILTER_KEYS = ["q", "tournament", "edition", "gamemode", "kind"] as const

const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "osu!taiko",
  fruits: "osu!catch",
  mania: "osu!mania",
}

export function MyTeamsClient({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const router = useRouter()
  const { user, loading: authLoading, login } = useAuth()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const workspacePaging = useListPage("wpage")
  const [createOpen, setCreateOpen] = useState(false)

  const showTeams = filters.values.kind !== "independent"
  const showWorkspaces =
    filters.values.kind !== "team"
    && !filters.values.tournament
    && !filters.values.edition
    && !filters.values.gamemode
  const query = useQuery({
    queryKey: ["my-teams", paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMyTeams(
        withPageParams(
          {
            q: filters.values.q,
            tournament: filters.values.tournament,
            edition: filters.values.edition,
            gamemode: filters.values.gamemode,
          },
          paging.page,
          paging.limit,
        ),
      ),
    enabled: Boolean(user) && showTeams,
  })
  const workspacesQuery = useQuery({
    queryKey: ["my-workspaces", workspacePaging.page, workspacePaging.limit, filters.values.q],
    queryFn: () =>
      listMyWorkspaces(
        withPageParams({ q: filters.values.q }, workspacePaging.page, workspacePaging.limit),
      ),
    enabled: Boolean(user) && showWorkspaces,
  })

  // Team cards open their workspace directly (created on first visit).
  const openTeam = useMutation({
    mutationFn: (editionId: number) => ensureEditionTeamWorkspace(String(editionId)),
    onSuccess: (data) => {
      const sheetId = sheetIdFromEnsureResult(data as Record<string, unknown>)
      if (!sheetId) {
        notify.error(t("edition.myTeamSheetMissing"))
        return
      }
      router.push(`/${lng}/sheets/${sheetId}`)
    },
    onError: (e) => notify.error(e),
  })

  const teamPage = useMemo(() => asPagedList<MyTeamCard>(query.data, paging.limit), [query.data, paging.limit])
  const workspacePage = useMemo(
    () => asPagedList<WorkspaceRow>(workspacesQuery.data, workspacePaging.limit),
    [workspacesQuery.data, workspacePaging.limit],
  )
  const rows = teamPage.items
  const workspaces = workspacePage.items
  const facets = teamPage.meta.facets
  const options = {
    tournaments: Array.isArray(facets?.tournaments)
      ? (facets.tournaments as { value: string; label: string }[])
      : [],
    editions: Array.isArray(facets?.editions)
      ? (facets.editions as { value: string; label: string; tournament?: string }[])
          .filter((row) => !filters.values.tournament || row.tournament === filters.values.tournament)
          .map(({ value, label }) => ({ value, label }))
      : [],
    gamemodes: Array.isArray(facets?.gamemodes) ? facets.gamemodes.map(String) : [],
  }
  const visibleTeams = showTeams ? rows : []
  const visibleWorkspaces = showWorkspaces
    ? filterIndependentWorkspaces(workspaces, filters.values)
    : []
  const total = (showTeams ? teamPage.meta.total : 0) + (showWorkspaces ? workspacePage.meta.total : 0)
  const shown = visibleTeams.length + visibleWorkspaces.length
  const loading = query.isLoading || workspacesQuery.isLoading

  if (authLoading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (!user) {
    return (
      <Stack spacing="loose" className="site-my-tourneys">
        <PageHeader title={t("myTeams.title")} description={t("myTeams.description")} />
        <EmptyState title={t("myTourneys.signInTitle")} description={t("myTourneys.signInHint")}>
          <Button onClick={() => login(`${window.location.origin}/${lng}/my-teams`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  return (
    <Stack spacing="loose" className="site-my-tourneys">
      <PageHeader
        title={t("myTeams.title")}
        description={t("myTeams.description")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            {t("dashboard:sheets.createWorkspace")}
          </Button>
        }
      />

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("myTeams.searchPlaceholder")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      >
        <FilterSelect
          label={t("myTeams.filterKind")}
          value={filters.values.kind}
          onChange={(kind) => filters.set({ kind })}
          options={[
            { value: "team", label: t("myTeams.kindTeam") },
            { value: "independent", label: t("dashboard:sheets.independent") },
          ]}
        />
        <FilterSelect
          label={t("myTeams.filterTournament")}
          value={filters.values.tournament}
          // A new tournament invalidates the previously picked edition.
          onChange={(tournament) => filters.set({ tournament, edition: "" })}
          options={options.tournaments}
        />
        <FilterSelect
          label={t("myTeams.filterEdition")}
          value={filters.values.edition}
          onChange={(edition) => filters.set({ edition })}
          options={options.editions}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.gamemode")}
          value={filters.values.gamemode}
          onChange={(gamemode) => filters.set({ gamemode })}
          options={options.gamemodes.map((value) => ({
            value,
            label: GAMEMODE_LABELS[value] ?? value,
          }))}
        />
      </ListFilters>

      {loading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {query.isError ? (
        <EmptyState title={t("myTeams.failed")}>
          <Button variant="outline" onClick={() => query.refetch()}>
            {t("dashboard:list.retry")}
          </Button>
        </EmptyState>
      ) : null}
      {!loading && !query.isError && total === 0 ? (
        <EmptyState title={t("myTeams.empty")} description={t("myTeams.emptyHint")}>
          <Button onClick={() => setCreateOpen(true)}>
            {t("dashboard:sheets.createWorkspace")}
          </Button>
          <Button variant="outline" render={<Link href={`/${lng}/tournaments`} />}>
            {t("nav.tournaments")}
          </Button>
        </EmptyState>
      ) : null}
      {total > 0 ? <ListCount shown={shown} total={total} /> : null}
      {total > 0 && shown === 0 ? (
        <EmptyState title={t("dashboard:list.emptyFiltered")}>
          <Button variant="outline" onClick={filters.clear}>
            {t("dashboard:list.clearFilters")}
          </Button>
        </EmptyState>
      ) : null}

      <div className="page-grid page-grid--cards">
        {visibleTeams.map((team) => (
          <EditionSummaryCard
            key={`team-${team.id}`}
            href={`/${lng}/tournaments/${team.tournament_id}/editions/${team.edition_id}/my-team`}
            onOpen={() => openTeam.mutate(team.edition_id)}
            name={team.name}
            meta={`${team.tournament_name} - ${team.edition_name}`}
            status={t(`dashboard:editionStatus.${team.status}`)}
            statusValue={team.status}
            coverUrl={team.logo_url}
            chips={editionFactChips({
              gamemode: team.gamemode,
              teamSize: team.team_size,
              minRank: team.min_rank,
              maxRank: team.max_rank,
            })}
          />
        ))}
        {visibleWorkspaces.map((workspace) => (
          <EditionSummaryCard
            key={`workspace-${String(workspace.id)}`}
            href={workspaceSheetHref(lng, workspace)}
            name={String(workspace.name ?? "—")}
            status={t("dashboard:sheets.independent")}
            dates={
              workspace.updatedAt ?? workspace.updated_at
                ? formatDate(String(workspace.updatedAt ?? workspace.updated_at), { locale: lng })
                : null
            }
          />
        ))}
      </div>

      {showTeams ? (
        <ListPagination
          page={teamPage.meta.page}
          limit={teamPage.meta.limit}
          total={teamPage.meta.total}
          pages={teamPage.meta.pages}
          shown={visibleTeams.length}
          disabled={query.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      ) : null}
      {showWorkspaces ? (
        <ListPagination
          page={workspacePage.meta.page}
          limit={workspacePage.meta.limit}
          total={workspacePage.meta.total}
          pages={workspacePage.meta.pages}
          shown={visibleWorkspaces.length}
          disabled={workspacesQuery.isFetching}
          onPageChange={workspacePaging.setPage}
          onLimitChange={workspacePaging.setLimit}
        />
      ) : null}

      <CreateWorkspaceDialog lng={lng} open={createOpen} onOpenChange={setCreateOpen} />
    </Stack>
  )
}
