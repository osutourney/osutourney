"use client"

import { editionPhase } from "@/lib/edition-status"
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Stack,
} from "@osutourney/ui"
import Link from "next/link"
import { EditionSummaryCard } from "@/features/dashboard/edition-summary-card"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { CreateWorkspaceDialog } from "@/features/sheets/create-workspace-dialog"
import { editionFactChips } from "@/lib/edition-card"
import { formatDate } from "@/lib/format-date"
import { workspaceSheetHref } from "@/lib/workspace-rows"
import { GAMEMODE_LABELS } from "@/features/dashboard/my-teams-model"
import type { MyTeamsPageModel } from "@/features/dashboard/use-my-teams-page"

export function MyTeamsView({ model }: { model: MyTeamsPageModel }) {
  const {
    t,
    user,
    authLoading,
    login,
    filters,
    paging,
    createOpen,
    setCreateOpen,
    query,
    workspacesQuery,
    openTeam,
    options,
    list,
    visibleTeams,
    visibleWorkspaces,
    total,
    shown,
    loading,
    lng,
  } = model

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
            status={t(`dashboard:editionPhase.${editionPhase(String(team.status))}`)}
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

      {total > 0 ? (
        <ListPagination
          page={list.meta.page}
          limit={list.meta.limit}
          total={total}
          pages={list.meta.pages}
          shown={shown}
          disabled={query.isFetching || workspacesQuery.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      ) : null}

      <CreateWorkspaceDialog lng={lng} open={createOpen} onOpenChange={setCreateOpen} />
    </Stack>
  )
}
