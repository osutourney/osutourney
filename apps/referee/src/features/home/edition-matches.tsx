import {
  editionMatchIndex,
  formatBestOfForRound,
  lobbyStaffIds,
  readMatchMeta,
  resolveBestOf,
} from "@osutourney/contracts"
import { t as i18nT, type Locale } from "@osutourney/i18n"
import {
  Badge,
  Button,
  EmptyState,
  FilterSelect,
  ListCount,
  ListFilters,
  ListPagination,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconArrowLeft } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  refereeListPaginationLabels,
  refereePageRange,
} from "../../lib/list-pagination-labels"
import {
  asPagedList,
  DEFAULT_LIST_LIMIT,
  withPageParams,
} from "../../lib/paged-list"
import type {
  AuthUser,
  RefereeRemoteClient,
  RemoteLobby,
  RemoteMatch,
  RemotePlayer,
  RemoteTeam,
  StaffEdition,
  StaffTournament,
} from "../../lib/remote-api"
import { RefMatchCard } from "./ref-match-card"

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

const UNASSIGNED = "__unassigned__"
const UNSCHEDULED = "__unscheduled__"

function idOf(row: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    if (row[key] != null && String(row[key]).trim() !== "") return String(row[key])
  }
  return null
}

function scoreOf(match: RemoteMatch): string {
  const result = (match.result ?? {}) as Record<string, unknown>
  const home = result.home_score ?? result.homeScore
  const away = result.away_score ?? result.awayScore
  return home == null || away == null ? "—" : `${String(home)} – ${String(away)}`
}

function humanizeOption(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

function teamLogoOf(team: RemoteTeam | undefined): string | null {
  if (!team) return null
  const raw = team.logo_url ?? team.logoUrl ?? team.icon ?? team.logo
  return typeof raw === "string" && raw.trim() ? raw.trim() : null
}

function countryOf(row: Record<string, unknown> | undefined): string | null {
  if (!row) return null
  for (const key of ["countryCode", "country_code", "country", "osuCountryCode"]) {
    const value = row[key]
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

function playerAvatarOf(player: RemotePlayer | undefined): string | null {
  if (!player) return null
  const nested = player.user?.avatarUrl
  if (typeof nested === "string" && nested.trim()) return nested.trim()
  const osuId = player.osuId ?? player.osu_id ?? player.user?.osuId
  if (osuId != null && String(osuId).trim()) return `https://a.ppy.sh/${String(osuId)}`
  return null
}

function sortRoster(players: RemotePlayer[]): RemotePlayer[] {
  return [...players].sort((a, b) => {
    const reserve = Number(Boolean(a.isReserve)) - Number(Boolean(b.isReserve))
    if (reserve !== 0) return reserve
    const rankA = typeof a.rank === "number" ? a.rank : Number.POSITIVE_INFINITY
    const rankB = typeof b.rank === "number" ? b.rank : Number.POSITIVE_INFINITY
    return rankA - rankB
  })
}

function groupMatchesByDate(matches: RemoteMatch[]) {
  const groups = new Map<string, { key: string; date: Date | null; rows: RemoteMatch[] }>()
  for (const match of matches) {
    const raw = idOf(match, "scheduledAt", "scheduled_at")
    const parsed = raw ? new Date(raw) : null
    const valid = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
    const key = valid ? valid.toISOString().slice(0, 10) : UNSCHEDULED
    const existing = groups.get(key)
    if (existing) {
      existing.rows.push(match)
    } else {
      groups.set(key, { key, date: valid, rows: [match] })
    }
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === UNSCHEDULED) return 1
    if (b.key === UNSCHEDULED) return -1
    return a.key.localeCompare(b.key)
  })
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
  const qc = useQueryClient()
  const editionId = String(edition.edition_id ?? edition.id)

  const [search, setSearch] = useState("")
  const [divisionFilter, setDivisionFilter] = useState("")
  const [roundFilter, setRoundFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(DEFAULT_LIST_LIMIT)

  const roundsQuery = useQuery({
    queryKey: ["edition-rounds", editionId],
    queryFn: () => remote.listRounds(editionId),
  })
  const divisionsQuery = useQuery({
    queryKey: ["edition-divisions", editionId],
    queryFn: () => remote.listDivisions(editionId),
  })
  const teamsQuery = useQuery({
    queryKey: ["edition-teams", editionId],
    queryFn: () => remote.listTeams(editionId),
  })
  const playersQuery = useQuery({
    queryKey: ["edition-players", editionId],
    queryFn: () => remote.listPlayers(editionId),
  })
  const editionDetailQuery = useQuery({
    queryKey: ["ref-edition", editionId],
    queryFn: () => remote.getEdition(editionId),
    initialData: edition,
  })

  const matchParams = useMemo(
    () =>
      withPageParams(
        {
          q: search.trim() || undefined,
          division:
            divisionFilter === UNASSIGNED
              ? "__none__"
              : divisionFilter || undefined,
          round: roundFilter || undefined,
          status: statusFilter || undefined,
        },
        page,
        limit,
      ),
    [search, divisionFilter, roundFilter, statusFilter, page, limit],
  )

  const matchesQuery = useQuery({
    queryKey: ["edition-matches", editionId, matchParams],
    queryFn: () => remote.listMatches(editionId, matchParams),
  })

  const matchPage = useMemo(
    () => asPagedList<RemoteMatch>(matchesQuery.data, limit),
    [matchesQuery.data, limit],
  )

  const matchIds = matchPage.items.map((row) => String(row.id)).filter(Boolean).join(",")
  const lobbiesQuery = useQuery({
    queryKey: ["edition-lobbies", editionId, matchIds],
    enabled: matchesQuery.isSuccess && matchIds.length > 0,
    queryFn: () => remote.listLobbies(editionId, { match_ids: matchIds }),
  })

  const claimMutation = useMutation({
    mutationFn: ({ lobbyId, leave }: { lobbyId: string; leave: boolean }) =>
      leave
        ? remote.leaveLobbyRole(lobbyId, "referee", user.id)
        : remote.joinLobbyRole(lobbyId, "referee", user.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["edition-lobbies", editionId] })
    },
  })

  const teamsById = useMemo(
    () => new Map((teamsQuery.data ?? []).map((tm) => [String(tm.id), tm])),
    [teamsQuery.data],
  )
  const playersByTeam = useMemo(() => {
    const map = new Map<string, RemotePlayer[]>()
    for (const player of playersQuery.data ?? []) {
      const teamId = idOf(player as Record<string, unknown>, "team_id", "teamId")
      if (!teamId) continue
      const list = map.get(teamId) ?? []
      list.push(player)
      map.set(teamId, list)
    }
    for (const [teamId, roster] of map) {
      map.set(teamId, sortRoster(roster))
    }
    return map
  }, [playersQuery.data])
  const roundsById = useMemo(
    () => new Map((roundsQuery.data ?? []).map((r) => [String(r.id), r])),
    [roundsQuery.data],
  )

  function sideMark(teamId: string | null): {
    name: string
    logo: string | null
    country: string | null
    muted: boolean
  } {
    if (!teamId) {
      return { name: "TBD", logo: null, country: null, muted: true }
    }
    const team = teamsById.get(teamId)
    const lead = (playersByTeam.get(teamId) ?? [])[0]
    return {
      name: team?.name ?? teamId,
      logo: teamLogoOf(team) ?? playerAvatarOf(lead),
      country: countryOf(team as Record<string, unknown> | undefined) ?? countryOf(lead as Record<string, unknown> | undefined),
      muted: !team,
    }
  }
  const editionSettings = editionDetailQuery.data?.settings ?? edition.settings
  const divisions = useMemo(() => divisionsQuery.data ?? [], [divisionsQuery.data])
  const showDivision = divisions.length > 1

  const lobbyRows = useMemo(
    () => asPagedList<RemoteLobby>(lobbiesQuery.data).items,
    [lobbiesQuery.data],
  )
  const lobbyById = useMemo(
    () => new Map(lobbyRows.map((l) => [String(l.id), l])),
    [lobbyRows],
  )
  const lobbyByMatchId = useMemo(() => {
    const map = new Map<string, RemoteLobby>()
    for (const lobby of lobbyRows) {
      const mid = idOf(lobby, "match_id", "matchId")
      if (mid && !map.has(mid)) map.set(mid, lobby)
    }
    return map
  }, [lobbyRows])

  const pageMatches = useMemo(
    () =>
      [...matchPage.items].sort((a, b) =>
        String(idOf(a, "scheduledAt", "scheduled_at") ?? "").localeCompare(
          String(idOf(b, "scheduledAt", "scheduled_at") ?? ""),
        ),
      ),
    [matchPage.items],
  )

  const groups = useMemo(() => groupMatchesByDate(pageMatches), [pageMatches])

  const divisionOptions = useMemo(
    () => [
      { value: UNASSIGNED, label: i18nT(locale, "dashboard:rows.unassigned") },
      ...divisions.map((d) => ({ value: String(d.id), label: d.name })),
    ],
    [divisions, locale],
  )
  const roundOptions = useMemo(
    () => (roundsQuery.data ?? []).map((r) => ({ value: String(r.id), label: r.name })),
    [roundsQuery.data],
  )
  const statusOptions = useMemo(() => {
    const facets = matchPage.meta.facets
    const fromFacets = Array.isArray(facets?.statuses)
      ? (facets.statuses as unknown[]).map(String).filter(Boolean)
      : []
    const set = new Set<string>(fromFacets)
    for (const m of matchPage.items) {
      if (m.status) set.add(String(m.status))
    }
    if (statusFilter) set.add(statusFilter)
    return [...set].sort().map((value) => ({ value, label: humanizeOption(value) }))
  }, [matchPage.meta.facets, matchPage.items, statusFilter])

  useEffect(() => {
    setPage(1)
  }, [search, divisionFilter, roundFilter, statusFilter, limit])

  useEffect(() => {
    if (page > matchPage.meta.pages) setPage(matchPage.meta.pages)
  }, [page, matchPage.meta.pages])

  const activeCount =
    (showDivision && divisionFilter ? 1 : 0) +
    (roundFilter ? 1 : 0) +
    (statusFilter ? 1 : 0)
  const clearFilters = () => {
    setSearch("")
    setDivisionFilter("")
    setRoundFilter("")
    setStatusFilter("")
  }

  const formatDateHeader = (date: Date | null) =>
    date
      ? new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(date)
      : i18nT(locale, "dashboard:matches.unscheduled")
  const formatTime = (iso: string | null) => {
    if (!iso) return "—"
    const d = new Date(iso)
    return Number.isNaN(d.getTime())
      ? "—"
      : new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(d)
  }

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

      <ListFilters
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={i18nT(locale, "dashboard:matches.filterPlaceholder")}
        activeCount={activeCount}
        onClear={clearFilters}
        labels={{
          search: i18nT(locale, "dashboard:list.search"),
          allFilters: i18nT(locale, "dashboard:list.allFilters"),
          clearFilters: i18nT(locale, "dashboard:list.clearFilters"),
        }}
      >
        {showDivision ? (
          <FilterSelect
            label={i18nT(locale, "dashboard:rows.division")}
            value={divisionFilter}
            onChange={setDivisionFilter}
            options={divisionOptions}
            allLabel={i18nT(locale, "dashboard:list.all")}
          />
        ) : null}
        <FilterSelect
          label={i18nT(locale, "dashboard:common.colRound")}
          value={roundFilter}
          onChange={setRoundFilter}
          options={roundOptions}
          allLabel={i18nT(locale, "dashboard:list.all")}
        />
        <FilterSelect
          label={i18nT(locale, "dashboard:common.colStatus")}
          value={statusFilter}
          onChange={setStatusFilter}
          options={statusOptions}
          allLabel={i18nT(locale, "dashboard:list.all")}
        />
      </ListFilters>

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
                  {group.rows.map((match) => {
                    const home = idOf(match, "home_team_id", "homeTeamId")
                    const away = idOf(match, "away_team_id", "awayTeamId")
                    const homeSide = sideMark(home)
                    const awaySide = sideMark(away)
                    if ((match as Record<string, unknown>).home_team_name) {
                      homeSide.name = String((match as Record<string, unknown>).home_team_name)
                    }
                    if ((match as Record<string, unknown>).away_team_name) {
                      awaySide.name = String((match as Record<string, unknown>).away_team_name)
                    }
                    const roundId = idOf(match, "round_id", "roundId")
                    const round = roundId ? roundsById.get(roundId) : undefined
                    const bestOf = resolveBestOf({
                      matchBestOf: match.bestOf ?? match.best_of,
                      roundSettings: round?.settings,
                      editionSettings,
                    })
                    const bestOfLabel =
                      bestOf != null
                        ? formatBestOfForRound(round?.settings, editionSettings)
                        : null
                    const meta = readMatchMeta(match.result)
                    const lobbyId = idOf(match, "lobby_id", "lobbyId")
                    const lobby =
                      (lobbyId ? lobbyById.get(lobbyId) : undefined) ??
                      lobbyByMatchId.get(String(match.id))
                    const matchIndex = editionMatchIndex(
                      null,
                      match as Record<string, unknown>,
                      lobby as Record<string, unknown> | undefined,
                    )
                    const mpId = lobby ? (lobby.externalId ?? lobby.external_id) : null
                    const isRef = lobby
                      ? lobbyStaffIds(lobby as Record<string, unknown>, "referee").includes(
                          String(user.id),
                        )
                      : false
                    const targetLobby: RemoteLobby | null =
                      lobby ??
                      (lobbyId
                        ? {
                            id: lobbyId,
                            name: `${homeSide.name} vs ${awaySide.name}`,
                            match_id: match.id,
                            edition_id: editionId,
                            round_id: roundId,
                            status: match.status,
                          }
                        : null)

                    return (
                      <RefMatchCard
                        key={String(match.id)}
                        homeLabel={homeSide.name}
                        awayLabel={awaySide.name}
                        homeLogo={homeSide.logo}
                        awayLogo={awaySide.logo}
                        homeCountry={homeSide.country}
                        awayCountry={awaySide.country}
                        homeMuted={homeSide.muted}
                        awayMuted={awaySide.muted}
                        homeSideLabel={i18nT(locale, "edition.sideRed")}
                        awaySideLabel={i18nT(locale, "edition.sideBlue")}
                        scoreLabel={scoreOf(match)}
                        roundLabel={round ? round.name : roundId ? roundId : "—"}
                        whenLabel={formatTime(idOf(match, "scheduledAt", "scheduled_at"))}
                        bestOfLabel={bestOfLabel}
                        eventLabel={meta.eventLabel}
                        indexBadge={
                          matchIndex != null ? (
                            <Badge variant="secondary" className="ref-match-card__index">
                              {t("matchIndexBadge").replace("{n}", String(matchIndex))}
                            </Badge>
                          ) : null
                        }
                        mpBadge={
                          mpId ? <Badge variant="default">#mp_{String(mpId)}</Badge> : null
                        }
                        status={
                          match.status ? (
                            <Badge variant="outline">{humanizeOption(String(match.status))}</Badge>
                          ) : null
                        }
                        actions={
                          <>
                            {lobby ? (
                              <Button
                                size="sm"
                                variant={isRef ? "outline" : "secondary"}
                                loading={claimMutation.isPending}
                                onClick={() =>
                                  claimMutation.mutate({ lobbyId: String(lobby.id), leave: isRef })
                                }
                              >
                                {isRef ? t("leaveReferee") : t("claimReferee")}
                              </Button>
                            ) : null}
                            {targetLobby ? (
                              <Button
                                size="sm"
                                onClick={() => onOpenMatch(targetLobby, edition)}
                              >
                                {t("openMatch")}
                              </Button>
                            ) : null}
                          </>
                        }
                      />
                    )
                  })}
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
