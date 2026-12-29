"use client"

import type { MyTournamentView } from '@osutourney/contracts/read-views';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import Link from "next/link"
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { EditionSummaryCard } from "@/features/dashboard/edition-summary-card"
import { ListCount, ListFilters, FilterSelect } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useAuth } from "@/features/auth/auth-provider"
import { listMyTournaments } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { cardStaff, editionDatesLabel, editionFactChips } from "@/lib/edition-card"
import { publicEditionId, publicTournamentId } from "@/lib/public-id"

type Involvement = "all" | "staff" | "player" | "both"

type MyEditionCard = Record<string, unknown> & {
  involvement?: string
  is_staff?: boolean
  is_player?: boolean
}

function involvementOf(card: MyEditionCard): Involvement {
  const raw = String(card.involvement ?? "")
  if (raw === "staff" || raw === "player" || raw === "both") return raw
  if (card.is_staff && card.is_player) return "both"
  if (card.is_staff) return "staff"
  if (card.is_player) return "player"
  return "all"
}

/** Map tournament-card snake_case fields onto an EditionRow-shaped object for helpers. */
function asEditionRow(card: MyEditionCard) {
  return {
    ...card,
    gamemode: card.gamemode,
    teamSize: card.team_size ?? card.teamSize,
    minRank: card.min_rank ?? card.minRank,
    maxRank: card.max_rank ?? card.maxRank,
    startsAt: card.starts_at ?? card.startsAt,
    endsAt: card.ends_at ?? card.endsAt,
    brand: {
      icon: typeof card.icon === "string" ? card.icon : null,
      cover: typeof card.cover === "string" ? card.cover : null,
      banner: typeof card.banner === "string" ? card.banner : null,
    },
  }
}

export function MyTourneysClient({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const { user, loading: authLoading, login } = useAuth()
  const filters = useUrlFilters(["q", "involvement", "status"] as const, { searchKey: "q" })
  const paging = useListPage()

  const query = useQuery({
    queryKey: ["my-tournaments", paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMyTournaments(
        withPageParams(
          {
            q: filters.values.q,
            involvement: filters.values.involvement,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
    enabled: Boolean(user),
  })

  const page = useMemo(() => asPagedList<MyTournamentView>(query.data, paging.limit), [query.data, paging.limit])
  const statusOptions = useMemo(() => {
    const facets = page.meta.facets
    const values = Array.isArray(facets?.statuses) ? facets.statuses.map(String) : []
    return values.map((value) => ({ value, label: humanizeOptionLabel(value) }))
  }, [page.meta.facets])

  const involvementOptions = useMemo(
    () => [
      { value: "all", label: t("myTourneys.filterAllRoles") },
      { value: "staff", label: t("myTourneys.filterStaff") },
      { value: "player", label: t("myTourneys.filterPlayer") },
      { value: "both", label: t("myTourneys.filterBoth") },
    ],
    [t],
  )

  const cards = page.items

  if (authLoading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (!user) {
    return (
      <Stack spacing="loose" className="site-my-tourneys">
        <PageHeader title={t("nav.myTourneys")} description={t("myTourneys.description")} />
        <EmptyState title={t("myTourneys.signInTitle")} description={t("myTourneys.signInHint")}>
          <Button onClick={() => login(`${window.location.origin}/${lng}/my-tourneys`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  return (
    <Stack spacing="loose" className="site-my-tourneys">
      <PageHeader
        title={t("nav.myTourneys")}
        description={t("myTourneys.description")}
        actions={
          <Toolbar>
            <Button size="sm" variant="outline" render={<Link href={`/${lng}/tournaments`} />}>
              {t("nav.tournaments")}
            </Button>
            <Button size="sm" render={<Link href={`/${lng}/dashboard`} />}>
              {t("nav.dashboard")}
            </Button>
          </Toolbar>
        }
      />

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("myTourneys.searchPlaceholder")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      >
        <FilterSelect
          label={t("myTourneys.filterAllRoles")}
          value={filters.values.involvement}
          onChange={(involvement) => filters.set({ involvement })}
          options={involvementOptions.filter((option) => option.value !== "all")}
        />
        <FilterSelect
          label={t("myTourneys.filterAllStatuses")}
          value={filters.values.status}
          onChange={(status) => filters.set({ status })}
          options={statusOptions}
        />
      </ListFilters>
      {page.meta.total > 0 ? <ListCount shown={cards.length} total={page.meta.total} /> : null}

      {query.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {query.error ? <Text className="toast--error">{t("myTourneys.failed")}</Text> : null}

      {!query.isLoading && !query.error && cards.length === 0 ? (
        <EmptyState title={t("myTourneys.empty")} description={t("myTourneys.emptyHint")}>
          <Button render={<Link href={`/${lng}/dashboard`} />}>{t("nav.dashboard")}</Button>
        </EmptyState>
      ) : null}

      <div className="page-grid page-grid--cards">
        {cards.map((card) => {
          const edition = asEditionRow(card)
          const tournamentId = publicTournamentId(card)
          const editionId = publicEditionId({ id: card.edition_id ?? card.id })
          const guildId = String(card.guild_id ?? "")
          const role = involvementOf(card)
          const statusKey = String(card.status ?? "draft")
          const factChips = editionFactChips(edition)
          const roleChips = [
            ...(role === "staff" || role === "both" ? [t("myTourneys.chipStaff")] : []),
            ...(role === "player" || role === "both" ? [t("myTourneys.chipPlayer")] : []),
          ]
          const href =
            guildId && tournamentId && editionId
              ? `/${lng}/dashboard/${guildId}/tournaments/${tournamentId}/editions/${editionId}`
              : tournamentId
                ? `/${lng}/tournaments/${tournamentId}`
                : `/${lng}/dashboard`
          return (
            <EditionSummaryCard
              key={`${tournamentId}-${editionId}`}
              href={href}
              name={String(card.edition_name ?? card.name ?? "")}
              tournamentName={String(card.name ?? "")}
              tournamentIcon={typeof card.icon === "string" ? card.icon : null}
              status={t(`dashboard:editionStatus.${statusKey}`)}
              edition={edition}
              chips={[...factChips, ...roleChips]}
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
        shown={cards.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
