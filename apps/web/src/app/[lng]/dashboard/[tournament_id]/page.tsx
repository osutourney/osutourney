"use client"

import { editionPhase } from "@/lib/edition-status"
import { TournamentDiscordCard } from "@/features/tournament-discord/tournament-discord-card"
import type { EditionListItemView } from '@osutourney/contracts/entity-views';
import {
  Button,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Stack,
} from "@osutourney/ui"
import { pickTournamentBrandAssets } from '@osutourney/contracts/branding';
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionSummaryCard } from "@/features/dashboard/edition-summary-card"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { labelOf } from "@/components/resource-list"
import { getTournament, listEditions } from "@/lib/dashboard-api"
import { CreateEditionDialog } from "@/features/dashboard/create-edition-dialog"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useCanonicalPublicRoute } from "@/hooks/use-canonical-public-route"
import { cardStaff, editionDatesLabel, editionFactChips } from "@/lib/edition-card"
import {
  editionFilterOptions,
} from "@/lib/edition-filters"
import { publicEditionId, publicTournamentId } from "@/lib/public-id"
import { useUrlFilters } from "@/lib/use-url-filters"

const FILTER_KEYS = ["q", "teamSize", "country", "timezone", "gamemode", "rank"] as const

const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "osu!taiko",
  fruits: "osu!catch",
  mania: "osu!mania",
}

export default function DashboardEditionsPage() {
  const { t } = useSiteI18n()
  const { lng, tournament_id } = useParams<{
    lng: string
    tournament_id: string
  }>()
  const [createOpen, setCreateOpen] = useState(false)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id],
    queryFn: () => getTournament(tournament_id),
  })
  const editions = useQuery({
    queryKey: ["dash-editions", tournament_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listEditions(
        tournament_id,
        withPageParams(
          {
            q: filters.values.q,
            teamSize: filters.values.teamSize,
            country: filters.values.country,
            gamemode: filters.values.gamemode,
            timezone: filters.values.timezone,
            rank: filters.values.rank,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  useCanonicalPublicRoute({ tournament: tournament.data ?? null })

  const tournamentRef =
    publicTournamentId({ tournament_id: tournament.data?.id, id: tournament.data?.id }) ||
    String(tournament_id)
  const tournamentSettings = tournament.data?.settings
  const tournamentName = tournament.data ? labelOf(tournament.data) : null
  const tournamentIcon = pickTournamentBrandAssets(tournament.data ?? {}).icon

  const page = useMemo(
    () => asPagedList<EditionListItemView>(editions.data, paging.limit),
    [editions.data, paging.limit],
  )
  const rows = page.items
  const fallback = useMemo(
    () => editionFilterOptions(rows, tournamentSettings),
    [rows, tournamentSettings],
  )
  const facets = page.meta.facets
  const options = {
    teamSizes: Array.isArray(facets?.teamSizes) ? facets.teamSizes.map(String) : fallback.teamSizes,
    countries: Array.isArray(facets?.countries) ? facets.countries.map(String) : fallback.countries,
    timezones: fallback.timezones,
    gamemodes: Array.isArray(facets?.gamemodes) ? facets.gamemodes.map(String) : fallback.gamemodes,
  }
  const visible = rows

  const toOptions = (values: string[], label: (value: string) => string = (v) => v) =>
    values.map((value) => ({ value, label: label(value) }))

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader
        title={t("dashboard:nav.editions")}
        description={t("dashboard:tournament.description")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            {t("dashboard:tournament.createEdition")}
          </Button>
        }
      />
      <TournamentDiscordCard lng={lng} tournamentId={tournament_id} />

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      >
        <FilterSelect
          label={t("dashboard:tournament.filters.teamSize")}
          value={filters.values.teamSize}
          onChange={(teamSize) => filters.set({ teamSize })}
          options={toOptions(options.teamSizes)}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.country")}
          value={filters.values.country}
          onChange={(country) => filters.set({ country })}
          options={toOptions(options.countries)}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.timezone")}
          value={filters.values.timezone}
          onChange={(timezone) => filters.set({ timezone })}
          options={toOptions(options.timezones)}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.gamemode")}
          value={filters.values.gamemode}
          onChange={(gamemode) => filters.set({ gamemode })}
          options={toOptions(options.gamemodes, (value) => GAMEMODE_LABELS[value] ?? value)}
        />
        <div className="list-filters__field">
          <span className="list-filters__label">{t("dashboard:tournament.filters.rank")}</span>
          <Input
            type="number"
            min={1}
            value={filters.values.rank}
            onChange={(event) => filters.set({ rank: event.target.value })}
            placeholder={t("dashboard:tournament.filters.rankPlaceholder")}
          />
        </div>
      </ListFilters>

      {editions.isLoading ? <LoadingState /> : null}
      {editions.isError ? (
        <EmptyState title={t("dashboard:list.loadFailed")}>
          <Button variant="outline" onClick={() => editions.refetch()}>
            {t("dashboard:list.retry")}
          </Button>
        </EmptyState>
      ) : null}
      {!editions.isLoading && !editions.isError && page.meta.total === 0 && filters.activeCount === 0 && !filters.values.q ? (
        <EmptyState
          title={t("dashboard:tournament.emptyEditions")}
          description={t("dashboard:tournament.emptyEditionsHint")}
        >
          <Button onClick={() => setCreateOpen(true)}>
            {t("dashboard:tournament.createEdition")}
          </Button>
        </EmptyState>
      ) : null}
      {page.meta.total > 0 ? <ListCount shown={visible.length} total={page.meta.total} /> : null}
      {rows.length > 0 && visible.length === 0 ? (
        <EmptyState title={t("dashboard:list.emptyFiltered")}>
          <Button variant="outline" onClick={filters.clear}>
            {t("dashboard:list.clearFilters")}
          </Button>
        </EmptyState>
      ) : null}

      <div className="page-grid page-grid--cards">
        {visible.map((edition) => {
          const editionRef = publicEditionId(edition)
          return (
            <EditionSummaryCard
              key={String(edition.id ?? editionRef)}
              href={`/${lng}/dashboard/${tournamentRef}/${editionRef}`}
              name={labelOf(edition)}
              status={t(`dashboard:editionPhase.${editionPhase(String(edition.status ?? "draft"))}`)}
              edition={edition}
              tournamentName={tournamentName}
              tournamentIcon={tournamentIcon}
              chips={editionFactChips(edition)}
              dates={editionDatesLabel(edition, lng)}
              staff={cardStaff(edition)}
            />
          )
        })}
      </div>
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={visible.length}
        disabled={editions.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />

      <CreateEditionDialog
        tournamentRef={tournamentRef}
        tournamentId={tournament_id}
        previousEditions={rows.map((row) => ({ id: String(publicEditionId(row)), name: labelOf(row) }))}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </Stack>
  )
}
