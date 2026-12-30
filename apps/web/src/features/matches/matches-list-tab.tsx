import { MATCH_PHASES, MATCH_PHASE_ACCENT, matchPhase, type MatchPhase } from '@osutourney/rules/match-phase';
import { useState } from 'react';
import { Button, EmptyState, LoadingState, Stack, Switch, TabsContent, Text } from '@osutourney/ui';
import { MatchStaffCard, type MatchStaffPerson } from '@/features/matches/match-staff-card';
import { useLobbyRoleAccess } from '@/features/competition/lobby-roles';
import { matchTimersFor } from '@/features/competition/match-timers';
import { FilterSelect, ListCount, ListFilters } from '@/components/list-filters';
import { ListPagination } from '@/components/list-pagination';
import { type RowAction } from '@/components/list-row';
import { matchDisplayMeta, matchScores } from '@/features/site/portal-data';
import { UNSCHEDULED } from '@/lib/group-by-date';
import { EditionDateTime } from '@/components/edition-datetime';
import '@/features/site/portal-cards.css';
import { type Row, idOf, roundIdOf, scheduledOf } from './match-rows';
import type { UrlFilters } from '../../lib/use-url-filters';
import type { UseQueryResult } from '@tanstack/react-query';
import type { PagedList } from '../../lib/paged-list';
import type { DateGroup } from '../../lib/group-by-date';
import type { QueryClient } from '@tanstack/react-query';

export function MatchesListTab({
  filters,
  t,
  showDivision,
  filterOptions,
  assignedToMe,
  setAssignedToMe,
  upcomingOnly,
  setUpcomingOnly,
  paging,
  myUserId,
  matches,
  allMatches,
  matchPage,
  groups,
  timezone,
  roundSettings,
  edition,
  teamById,
  sideMark,
  teamName,
  lobbyForMatch,
  roundName,
  lobbyBase,
  menuFor,
  staffByUserId,
  qc,
  edition_id,
}: {
  filters: UrlFilters<"q" | "division" | "round" | "status">;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  showDivision: boolean;
  filterOptions: { division: { value: string; label: string; }[]; round: { value: string; label: string; }[]; status: { value: string; label: string; }[]; };
  assignedToMe: boolean;
  setAssignedToMe: (next: boolean) => void;
  upcomingOnly: boolean;
  setUpcomingOnly: (next: boolean) => void;
  paging: { page: number; limit: number; setPage: (nextPage: number) => void; setLimit: (nextLimit: number) => void; };
  myUserId: string;
  matches: UseQueryResult<unknown, Error>;
  allMatches: Row[];
  matchPage: PagedList<Row>;
  groups: DateGroup<Row>[];
  timezone: string;
  roundSettings: Map<string, unknown>;
  edition: UseQueryResult<Record<string, unknown>, Error>;
  teamById: Map<string, Row>;
  sideMark: (team: Row | undefined) => { logo: string | null; country: string | null; };
  teamName: Map<string, string>;
  lobbyForMatch: (match: Row) => Row | undefined;
  roundName: Map<string, string>;
  lobbyBase: string;
  menuFor: (match: Row) => RowAction[];
  staffByUserId: Map<string, MatchStaffPerson>;
  qc: QueryClient;
  edition_id: string;
}) {
  const access = useLobbyRoleAccess(edition_id);
  const [phase, setPhase] = useState<MatchPhase | null>(null);
  const phaseOf = (match: Row) =>
    matchPhase({
      status: String(match.status ?? ""),
      scheduledAt: scheduledOf(match),
      hasTeams: Boolean(idOf(match, "home_team_id") && idOf(match, "away_team_id")),
    });
  const counts = new Map<MatchPhase, number>();
  for (const match of groups.flatMap((group) => group.rows)) counts.set(phaseOf(match), (counts.get(phaseOf(match)) ?? 0) + 1);
  // A phase that left the page stops narrowing it.
  const picked = phase && counts.has(phase) ? phase : null;
  const shownGroups = picked
    ? groups.map((group) => ({ ...group, rows: group.rows.filter((match) => phaseOf(match) === picked) })).filter((group) => group.rows.length > 0)
    : groups;
  return (
    <TabsContent value="matches">
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:matches.filterPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          {showDivision ? (
            <FilterSelect
              label={t("dashboard:rows.division")}
              value={filters.values.division}
              onChange={(division) => filters.set({ division })}
              options={filterOptions.division}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:common.colRound")}
            value={filters.values.round}
            onChange={(round) => filters.set({ round })}
            options={filterOptions.round}
          />
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={filterOptions.status}
          />
          <label className="list-filters__switch">
            <Switch
              checked={assignedToMe}
              onCheckedChange={(checked) => {
                setAssignedToMe(checked)
                paging.setPage(1)
              }}
              disabled={!myUserId}
            />
            <span>{t("dashboard:matches.assignedToMe")}</span>
          </label>
          <label className="list-filters__switch">
            <Switch
              checked={upcomingOnly}
              onCheckedChange={(checked) => {
                setUpcomingOnly(checked)
                paging.setPage(1)
              }}
            />
            <span>{t("dashboard:matches.upcomingOnly")}</span>
          </label>
        </ListFilters>

        {matches.isLoading ? <LoadingState /> : null}
        {matches.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => matches.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!matches.isLoading && !matches.isError && allMatches.length === 0 ? (
          filters.activeCount === 0 && (assignedToMe || upcomingOnly) ? (
            <EmptyState
              title={t(assignedToMe ? "dashboard:matches.noneAssigned" : "dashboard:matches.noneUpcoming")}
              description={t(assignedToMe ? "dashboard:matches.noneAssignedHint" : "dashboard:matches.noneUpcomingHint")}
            >
              <Button
                variant="outline"
                onClick={() => {
                  setAssignedToMe(false)
                  setUpcomingOnly(false)
                }}
              >
                {t("dashboard:matches.showAll")}
              </Button>
            </EmptyState>
          ) : filters.activeCount > 0 ? (
            <EmptyState title={t("dashboard:list.emptyFiltered")}>
              <Button
                variant="outline"
                onClick={() => {
                  filters.clear()
                  setAssignedToMe(false)
                  setUpcomingOnly(false)
                }}
              >
                {t("dashboard:list.clearFilters")}
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              title={t("dashboard:competition.emptyMatches")}
              description={t("dashboard:matches.emptyHint")}
            />
          )
        ) : null}
        {matchPage.meta.total > 0 ? <ListCount shown={allMatches.length} total={matchPage.meta.total} /> : null}

        {counts.size > 0 ? (
          <div className="match-phases" role="group" aria-label={t("dashboard:common.colStatus")}>
            {MATCH_PHASES.filter((key) => counts.has(key)).map((key) => (
              <button
                key={key}
                type="button"
                data-accent={MATCH_PHASE_ACCENT[key]}
                aria-pressed={picked === key}
                onClick={() => setPhase(picked === key ? null : key)}
              >
                {t(`edition.matchPhase.${key}`)} <strong>{counts.get(key)}</strong>
              </button>
            ))}
          </div>
        ) : null}

        {shownGroups.map((group) => (
          <section key={group.key} className="list-group">
            <Text className="list-group__title" style={{ fontWeight: 600 }}>
              {group.key === UNSCHEDULED ? (
                t("dashboard:matches.unscheduled")
              ) : (
                <EditionDateTime
                  value={group.date}
                  timezone={timezone}
                  options={{ dateStyle: "full" }}
                />
              )}
            </Text>
            <div className="list-stack">
              {group.rows.map((match) => {
                const home = idOf(match, "home_team_id")
                const away = idOf(match, "away_team_id")
                const round = roundIdOf(match)
                const displayMeta = matchDisplayMeta(match, {
                  roundSettings: round ? roundSettings.get(round) : undefined,
                  editionSettings: edition.data?.settings,
                })
                const scores = matchScores(match)
                const homeTeam = home ? teamById.get(home) : undefined
                const awayTeam = away ? teamById.get(away) : undefined
                const homeMark = sideMark(homeTeam)
                const awayMark = sideMark(awayTeam)
                const homeLabel = home ? (teamName.get(home) ?? home) : t("edition.scheduleTbd")
                const awayLabel = away ? (teamName.get(away) ?? away) : t("edition.scheduleTbd")
                const lobby = lobbyForMatch(match)
                const lobbyId = lobby ? String(lobby.id) : idOf(match, "lobby_id")
                const hasScore = scores.home != null || scores.away != null
                return (
                  <MatchStaffCard
                    key={String(match.id)}
                    match={match}
                    lobby={lobby}
                    homeLabel={homeLabel}
                    awayLabel={awayLabel}
                    homeLogo={homeMark.logo}
                    awayLogo={awayMark.logo}
                    homeCountry={homeMark.country}
                    awayCountry={awayMark.country}
                    homeId={home}
                    awayId={away}
                    roundLabel={round ? (roundName.get(round) ?? round) : "—"}
                    whenLabel={
                      <EditionDateTime
                        value={scheduledOf(match)}
                        timezone={timezone}
                        options={{ timeStyle: "short" }}
                      />
                    }
                    scoreLabel={
                      hasScore ? `${scores.home ?? "–"} – ${scores.away ?? "–"}` : null
                    }
                    sheetHref={lobbyId ? `${lobbyBase}/${lobbyId}` : null}
                    menuActions={menuFor(match)}
                    timers={matchTimersFor(edition.data?.settings, roundSettings.get(round ?? ""))}
                    displayMeta={displayMeta}
                    scheduledAt={scheduledOf(match)}
                    staffByUserId={staffByUserId}
                    access={access}
                    onStaffChanged={() => {
                      void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
                      void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
                    }}
                  />
                )
              })}
            </div>
          </section>
        ))}
        <ListPagination
          page={matchPage.meta.page}
          limit={matchPage.meta.limit}
          total={matchPage.meta.total}
          pages={matchPage.meta.pages}
          shown={allMatches.length}
          disabled={matches.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>
    </TabsContent>
  );
}
