"use client"

import { Button, EmptyState, Input, LoadingState, Stack } from "@osutourney/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useListPage } from "@/lib/use-list-page"
import { TournamentSummaryCard } from "@/components/tournament-summary-card"
import {
  loadTournamentDirectoryCards,
} from "@/features/site/load-tournament-directory"
import type { Paginated, TournamentCard } from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { countryName } from "@/lib/countries"
import { editionFilterOptions, type EditionRow } from "@/lib/edition-filters"
import { useUrlFilters } from "@/lib/use-url-filters"
import "@/components/shells/site-tournament-site-list.css"

const FILTER_DEBOUNCE_MS = 300
const FILTER_KEYS = ["q", "teamSize", "country", "timezone", "gamemode", "rank"] as const

const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "osu!taiko",
  fruits: "osu!catch",
  mania: "osu!mania",
}

function cardHref(lng: string, card: TournamentCard) {
  const tournamentId = String(
    card.tournament_id ?? card.id ?? "",
  )
  // Hub page (sidebar editions) — not deep-link into a draft edition.
  return `/${lng}/tournaments/${tournamentId}`
}

/** Adapts a public card (snake_case) to the shape shared by the edition filters. */
function cardAsEditionRow(card: TournamentCard): EditionRow {
  return {
    name: card.name,
    shortName: card.short_name,
    teamSize: card.team_size,
    gamemode: card.gamemode,
    minRank: card.min_rank,
    maxRank: card.max_rank,
    countries: card.countries,
    settings: { timezone: card.timezone },
  }
}

export function TournamentsDirectoryClient({
  initial,
}: {
  initial?: Paginated<TournamentCard> | null
}) {
  const { lng, t } = useSiteI18n()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [debouncedQ, setDebouncedQ] = useState(filters.values.q)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQ(filters.values.q), FILTER_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [filters.values.q])

  const unfilteredFirstPage =
    !debouncedQ &&
    paging.page === 1 &&
    paging.limit === 20 &&
    !filters.values.teamSize &&
    !filters.values.country &&
    !filters.values.timezone &&
    !filters.values.gamemode &&
    !filters.values.rank

  const query = useQuery({
    queryKey: [
      "site-tournaments-cards",
      debouncedQ,
      paging.page,
      paging.limit,
      filters.values.teamSize,
      filters.values.country,
      filters.values.timezone,
      filters.values.gamemode,
      filters.values.rank,
    ],
    queryFn: () =>
      loadTournamentDirectoryCards(debouncedQ, paging.page, paging.limit, "client", {
        teamSize: filters.values.teamSize,
        country: filters.values.country,
        timezone: filters.values.timezone,
        gamemode: filters.values.gamemode,
        rank: filters.values.rank,
      }),
    initialData: unfilteredFirstPage ? (initial ?? undefined) : undefined,
    // Keep the last page (and its filter facets) on screen while a new filter loads.
    placeholderData: keepPreviousData,
  })
  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const total = Number(query.data?.meta?.total ?? items.length)
  const pages = Math.max(1, Math.ceil(total / paging.limit) || 1)

  const facets = (query.data?.meta as { facets?: Record<string, unknown> } | undefined)?.facets
  const rows = useMemo(() => items.map(cardAsEditionRow), [items])
  const fallback = useMemo(() => editionFilterOptions(rows, null), [rows])
  const options = {
    teamSizes: Array.isArray(facets?.teamSizes) ? facets.teamSizes.map(String) : fallback.teamSizes,
    countries: Array.isArray(facets?.countries) ? facets.countries.map(String) : fallback.countries,
    timezones: Array.isArray(facets?.timezones) ? facets.timezones.map(String) : fallback.timezones,
    gamemodes: Array.isArray(facets?.gamemodes) ? facets.gamemodes.map(String) : fallback.gamemodes,
  }
  const visible = items

  // The active value is always an option, formatted like the rest (e.g. "1v1", country name).
  const toOptions = (values: string[], current: string, label: (value: string) => string = (v) => v) =>
    [...new Set(current ? [...values, current] : values)].map((value) => ({ value, label: label(value) }))

  return (
    <Stack spacing="loose">
      <div className="site-tournament-site-list__header">
        <h1 className="site-tournament-site-list__title">{t("tournaments.title")}</h1>
        <p className="site-tournament-site-list__lead">{t("tournaments.description")}</p>
      </div>

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("tournaments.searchPlaceholder")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      >
        <FilterSelect
          label={t("dashboard:tournament.filters.teamSize")}
          value={filters.values.teamSize}
          onChange={(teamSize) => filters.set({ teamSize })}
          options={toOptions(options.teamSizes, filters.values.teamSize, (n) => t("tournaments.teamSizeOption", { n }))}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.country")}
          value={filters.values.country}
          onChange={(country) => filters.set({ country })}
          options={toOptions(options.countries, filters.values.country, (code) => countryName(code, lng))}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.timezone")}
          value={filters.values.timezone}
          onChange={(timezone) => filters.set({ timezone })}
          options={toOptions(options.timezones, filters.values.timezone)}
        />
        <FilterSelect
          label={t("dashboard:tournament.filters.gamemode")}
          value={filters.values.gamemode}
          onChange={(gamemode) => filters.set({ gamemode })}
          options={toOptions(options.gamemodes, filters.values.gamemode, (value) => GAMEMODE_LABELS[value] ?? value)}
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

      {query.isLoading ? <LoadingState>{t("tournaments.loading")}</LoadingState> : null}
      {query.isError ? (
        <EmptyState title={t("dashboard:list.loadFailed")}>
          <Button variant="outline" onClick={() => query.refetch()}>
            {t("dashboard:list.retry")}
          </Button>
        </EmptyState>
      ) : null}
      {total > 0 ? <ListCount shown={visible.length} total={total} /> : null}
      {!query.isLoading && !query.isError && visible.length === 0 ? (
        <EmptyState title={t("tournaments.empty")} description={t("tournaments.emptyHint")}>
          {filters.activeCount > 0 ? (
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          ) : null}
        </EmptyState>
      ) : null}
      <div className="page-grid page-grid--cards">
        {visible.map((row) => {
          const key = String(row.edition_id ?? row.tournament_id ?? row.id)
          return <TournamentSummaryCard key={key} card={row} href={cardHref(lng, row)} />
        })}
      </div>
      <ListPagination
        page={paging.page}
        limit={paging.limit}
        total={total}
        pages={pages}
        shown={visible.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
