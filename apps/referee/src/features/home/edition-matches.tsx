import { t as i18nT, type Locale } from "@osutourney/i18n"
import {
  Button,
  EmptyState,
  ListCount,
  ListPagination,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconArrowLeft } from "@tabler/icons-react"
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  refereeListPaginationLabels,
  refereePageRange,
} from "../../lib/list-pagination-labels"
import type {
  AuthUser,
  RefereeRemoteClient,
  RemoteLobby,
  StaffEdition,
  StaffTournament,
} from "../../lib/remote-api"
import { EditionMatchFilters } from "./edition-match-filters"
import { UNSCHEDULED } from "./edition-match-helpers"
import { EditionMatchRow } from "./edition-match-row"
import { useEditionMatches } from "./use-edition-matches"

type EditionMatchesProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  remote: RefereeRemoteClient
  user: AuthUser
  edition: StaffEdition
  tournament?: StaffTournament
  onBack: () => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
}

export function EditionMatches({
  t,
  locale,
  remote,
  user,
  edition,
  tournament,
  onBack,
  onOpenMatch,
}: EditionMatchesProps) {
  const editionId = String(edition.edition_id ?? edition.id)
  const {
    filters,
    setPage,
    setLimit,
    matchesQuery,
    matchPage,
    groups,
    claimMutation,
    teamsById,
    playersByTeam,
    roundsById,
    editionSettings,
    lobbyById,
  } = useEditionMatches({ locale, remote, user, edition, editionId })
  const { search, activeCount, clearFilters } = filters

  const formatDateHeader = (date: Date | null) =>
    date
      ? new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(date)
      : i18nT(locale, "dashboard:matches.unscheduled")

  const range = refereePageRange(
    matchPage.meta.page,
    matchPage.meta.limit,
    matchPage.meta.total,
    matchPage.items.length,
  )
  const emptyList = !matchesQuery.isLoading && matchPage.meta.total === 0 && !activeCount && !search

  return (
    <Stack spacing="loose">
      <Toolbar>
        <Button size="sm" variant="ghost" onClick={onBack}>
          <IconArrowLeft size={16} />
          <span>{t("backToHome")}</span>
        </Button>
        <Text style={{ fontWeight: 700, fontSize: "1.125rem" }}>
          {tournament?.name && tournament.name !== edition.name ? `${tournament.name} · ` : ""}
          {edition.name} — {t("editionMatchesTitle")}
        </Text>
      </Toolbar>

      <EditionMatchFilters locale={locale} filters={filters} />

      {matchesQuery.isLoading ? (
        <LoadingState />
      ) : emptyList ? (
        <EmptyState title={t("editionMatchesEmpty")} />
      ) : (
        <>
          <ListCount
            shown={matchPage.items.length}
            total={matchPage.meta.total}
            label={
              matchPage.meta.pages <= 1 && !activeCount && !search
                ? i18nT(locale, "dashboard:list.count", { count: matchPage.meta.total })
                : i18nT(locale, "dashboard:list.countFiltered", {
                    shown: matchPage.items.length,
                    total: matchPage.meta.total,
                  })
            }
          />
          {matchPage.items.length === 0 ? (
            <EmptyState title={i18nT(locale, "dashboard:list.emptyFiltered")}>
              <Button variant="outline" onClick={clearFilters}>
                {i18nT(locale, "dashboard:list.clearFilters")}
              </Button>
            </EmptyState>
          ) : (
            groups.map((group) => (
              <section key={group.key} className="list-group">
                <Text className="list-group__title" style={{ fontWeight: 600 }}>
                  {group.key === UNSCHEDULED ? formatDateHeader(null) : formatDateHeader(group.date)}
                </Text>
                <div className="list-stack">
                  {group.rows.map((match) => (
                    <EditionMatchRow
                      key={String(match.id)}
                      t={t}
                      locale={locale}
                      user={user}
                      match={match}
                      editionId={editionId}
                      edition={edition}
                      editionSettings={editionSettings}
                      teamsById={teamsById}
                      playersByTeam={playersByTeam}
                      roundsById={roundsById}
                      lobbyById={lobbyById}
                      claimPending={claimMutation.isPending}
                      onClaim={claimMutation.mutate}
                      onOpenMatch={onOpenMatch}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
          <ListPagination
            page={matchPage.meta.page}
            pages={matchPage.meta.pages}
            total={matchPage.meta.total}
            limit={matchPage.meta.limit}
            from={range.from}
            to={range.to}
            disabled={matchesQuery.isFetching}
            onPageChange={setPage}
            onLimitChange={setLimit}
            labels={refereeListPaginationLabels(
              locale,
              matchPage.meta.page,
              matchPage.meta.pages,
              range.from,
              range.to,
              matchPage.meta.total,
            )}
          />
        </>
      )}
    </Stack>
  )
}
