"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { readMatchMeta } from "@osutourney/contracts"
import { MatchMetaDialog } from "@/components/match-meta-dialog"
import { MatchStaffCard } from "@/components/match-staff-card"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { CreateQualifierLobbyDialog } from "@/features/competition/create-qualifier-lobby-dialog"
import { GenerateQualifierLobbiesDialog } from "@/features/competition/generate-qualifier-lobbies-dialog"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { matchTimersFor } from "@/features/competition/match-timers"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDiscordId,
  rowUserDisplayName,
} from "@/components/entity-row-fields"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import {
  forfeitLobby,
  listLobbies,
  listMatches,
  listRounds,
} from "@/features/competition/api"
import { lobbyMode, lobbyNodeId, lobbyStaffIds } from "@/features/competition/node-utils"
import { useAuth } from "@/features/auth/auth-provider"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { getEdition, listPlayers, listStaff, listTeams } from "@/features/dashboard/api"
import { asRecordArray } from "@/lib/format-record"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  groupPlayersByTeam,
  matchDisplayMeta,
  matchScores,
  playerAvatar,
  playerCountry,
  sortRoster,
  teamLogo,
} from "@/features/site/portal-data"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { groupByDate, UNSCHEDULED } from "@/lib/group-by-date"
import { UNASSIGNED, optionValues } from "@/lib/list-filters"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { EditionDateTime } from "@/components/edition-datetime"
import { isQualifierRound } from "@/lib/round-kind"
import { useUrlFilters } from "@/lib/use-url-filters"
import "@/features/site/portal-cards.css"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "division", "round", "status"] as const

const idOf = (row: Row, ...keys: string[]): string | null => {
  for (const key of keys) {
    if (row[key] != null) return String(row[key])
  }
  return null
}
const roundIdOf = (row: Row) => idOf(row, "round_id", "roundId")
const scheduledOf = (row: Row) => idOf(row, "scheduledAt", "scheduled_at")

function streamUrlOf(match: Row): string | null {
  const url = readMatchMeta(match.result).streamUrl
  return typeof url === "string" && /^https?:\/\//.test(url) ? url : null
}

export default function MatchesPage() {
  const { t, lng } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const { guild_id, tournament_id, edition_id } = useParams<{
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const editionIdNum = toEntityId(edition_id)
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const searchParams = useSearchParams()
  const [lobbyOpen, setLobbyOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [qualifierRoundId, setQualifierRoundId] = useState("")
  const [metaMatch, setMetaMatch] = useState<Row | null>(null)
  const [assignedToMe, setAssignedToMe] = useState(false)

  useEffect(() => {
    if (searchParams.get("generateQuals") === "1") setGenerateOpen(true)
  }, [searchParams])
  const timezone = useEditionTimezone(edition_id)
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const lobbyBase = `${editionBase}/matches/lobbies`

  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(editionIdNum),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const staff = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
  })

  const staffByUserId = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string
        avatarUrl: string | null
        osuId: string | null
        osuUsername: string | null
        osuAvatarUrl: string | null
        discordId: string | null
        discordUsername: string | null
        discordAvatarUrl: string | null
      }
    >()
    for (const row of asRecordArray(staff.data)) {
      const uid = String(row.user_id ?? row.userId ?? "")
      if (!uid) continue
      map.set(uid, {
        name: rowUserDisplayName(row),
        avatarUrl: rowUserAvatar(row),
        osuId: row.osuId != null ? String(row.osuId) : row.osu_id != null ? String(row.osu_id) : null,
        osuUsername:
          typeof row.osuUsername === "string"
            ? row.osuUsername
            : typeof row.osu_username === "string"
              ? row.osu_username
              : null,
        osuAvatarUrl:
          typeof row.osuAvatarUrl === "string"
            ? row.osuAvatarUrl
            : typeof row.osu_avatar_url === "string"
              ? row.osu_avatar_url
              : null,
        discordId: rowUserDiscordId(row),
        discordUsername:
          typeof row.discordUsername === "string"
            ? row.discordUsername
            : typeof row.discord_username === "string"
              ? row.discord_username
              : null,
        discordAvatarUrl:
          typeof row.discordAvatarUrl === "string"
            ? row.discordAvatarUrl
            : typeof row.discord_avatar_url === "string"
              ? row.discord_avatar_url
              : null,
      })
    }
    return map
  }, [staff.data])

  const room = useMemo(() => ({ edition_id: editionIdNum }), [editionIdNum])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["lobby", "match", "round", "competition"])) return
    void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
    void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
  })

  const roundRows = useMemo(() => asPagedList<Row>(rounds.data, paging.limit).items, [rounds.data, paging.limit])
  const divisionRows = useMemo(() => (divisions.data ?? []) as Row[], [divisions.data])
  const showDivision = multiDivision && divisionRows.length > 1
  const roundName = useMemo(
    () => new Map(roundRows.map((round) => [String(round.id), labelOf(round)])),
    [roundRows],
  )
  const roundSettings = useMemo(
    () => new Map(roundRows.map((round) => [String(round.id), round.settings])),
    [roundRows],
  )
  const qualifierRounds = useMemo(() => roundRows.filter(isQualifierRound), [roundRows])
  const activeQualifierId =
    qualifierRoundId || (qualifierRounds[0] ? String(qualifierRounds[0].id) : "")

  const qualifierRoundIds = useMemo(
    () => new Set(qualifierRounds.map((round) => String(round.id))),
    [qualifierRounds],
  )
  const matches = useQuery({
    queryKey: ["matches", edition_id, paging.page, paging.limit, filters.values, [...qualifierRoundIds].join(",")],
    enabled: rounds.isSuccess,
    queryFn: () =>
      listMatches(
        editionIdNum,
        withPageParams(
          {
            q: filters.values.q,
            division: filters.values.division,
            round: filters.values.round,
            status: filters.values.status,
            excludeRounds: [...qualifierRoundIds].join(","),
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const matchPage = useMemo(() => asPagedList<Row>(matches.data, paging.limit), [matches.data, paging.limit])
  const matchIds = matchPage.items.map((row) => String(row.id ?? "")).filter(Boolean).join(",")
  const pageTeamIds = useMemo(() => {
    const ids = new Set<string>()
    for (const row of matchPage.items) {
      const home = idOf(row, "home_team_id")
      const away = idOf(row, "away_team_id")
      if (home) ids.add(home)
      if (away) ids.add(away)
    }
    return [...ids].join(",")
  }, [matchPage.items])
  const lobbies = useQuery({
    queryKey: ["lobbies", edition_id, matchIds],
    enabled: matches.isSuccess && matchIds.length > 0,
    queryFn: () => listLobbies(editionIdNum, { match_ids: matchIds }),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id, pageTeamIds],
    enabled: matches.isSuccess && pageTeamIds.length > 0,
    queryFn: () => listTeams({ edition_id, ids: pageTeamIds }),
  })
  const players = useQuery({
    queryKey: ["match-side-players", edition_id],
    enabled: matches.isSuccess && pageTeamIds.length > 0,
    queryFn: () => listPlayers({ edition_id, limit: "500" }),
  })
  const teamRows = useMemo(() => asPagedList<Row>(teams.data, paging.limit).items, [teams.data, paging.limit])
  const teamById = useMemo(
    () => new Map(teamRows.map((team) => [String(team.id), team])),
    [teamRows],
  )
  const teamName = useMemo(
    () => new Map(teamRows.map((team) => [String(team.id), labelOf(team)])),
    [teamRows],
  )
  const playersByTeam = useMemo(() => {
    const grouped = groupPlayersByTeam(asPagedList<Row>(players.data, 500).items)
    const sorted = new Map<string, Row[]>()
    for (const [teamId, roster] of grouped) {
      sorted.set(teamId, sortRoster(roster))
    }
    return sorted
  }, [players.data])

  function sideMark(team: Row | undefined): { logo: string | null; country: string | null } {
    if (!team) return { logo: null, country: null }
    const roster = playersByTeam.get(String(team.id)) ?? []
    const lead = roster[0]
    return {
      logo: teamLogo(team) ?? (lead ? playerAvatar(lead) : null),
      country: rowUserCountry(team) ?? (lead ? playerCountry(lead) : null),
    }
  }
  const lobbyRows = useMemo(() => asPagedList<Row>(lobbies.data, paging.limit).items, [lobbies.data, paging.limit])
  const lobbyById = useMemo(
    () => new Map(lobbyRows.map((lobby) => [String(lobby.id), lobby])),
    [lobbyRows],
  )
  const lobbyByMatchId = useMemo(() => {
    const map = new Map<string, Row>()
    for (const lobby of lobbyRows) {
      const mid = idOf(lobby, "match_id", "matchId")
      if (mid) map.set(mid, lobby)
    }
    return map
  }, [lobbyRows])

  const lobbyForMatch = useCallback(
    (match: Row): Row | undefined => {
      const byId = lobbyById.get(idOf(match, "lobby_id") ?? "")
      if (byId) return byId
      return lobbyByMatchId.get(String(match.id ?? ""))
    },
    [lobbyById, lobbyByMatchId],
  )
  const qualifierLobbiesQuery = useQuery({
    queryKey: ["qualifier-lobbies", edition_id, activeQualifierId, paging.page, paging.limit],
    enabled: Boolean(activeQualifierId),
    queryFn: () =>
      listLobbies(
        editionIdNum,
        withPageParams({ round: activeQualifierId }, paging.page, paging.limit),
      ),
  })
  const qualifierPage = useMemo(
    () => asPagedList<Row>(qualifierLobbiesQuery.data, paging.limit),
    [qualifierLobbiesQuery.data, paging.limit],
  )
  /** Bracket / head-to-head matches only — qualifier lobbies live on the Qualifiers tab. */
  const allMatches = matchPage.items
  const myUserId = user?.id ? String(user.id) : ""

  const visibleMatches = useMemo(() => {
    if (!assignedToMe || !myUserId) return allMatches
    return allMatches.filter((row) => {
      const lobby = lobbyForMatch(row)
      if (!lobby) return false
      const staff = [
        ...lobbyStaffIds(lobby, "referee"),
        ...lobbyStaffIds(lobby, "streamer"),
        ...lobbyStaffIds(lobby, "caster"),
      ]
      return staff.includes(myUserId)
    })
  }, [allMatches, assignedToMe, myUserId, lobbyForMatch])

  const groups = useMemo(
    () =>
      groupByDate(
        [...visibleMatches].sort((a, b) =>
          String(scheduledOf(a) ?? "").localeCompare(String(scheduledOf(b) ?? "")),
        ),
        scheduledOf,
      ),
    [visibleMatches],
  )

  const qualifierLobbies = useMemo(
    () => qualifierPage.items.filter((lobby) => !lobbyNodeId(lobby)),
    [qualifierPage.items],
  )

  async function forfeitSide(match: Row, side: "home" | "away") {
    const lobby = lobbyForMatch(match)
    if (!lobby) {
      notify.error(t("dashboard:matches.forfeitNoLobby"))
      return
    }
    const home = teamName.get(idOf(match, "home_team_id") ?? "") ?? t("dashboard:competitionFlow.sideRed")
    const away = teamName.get(idOf(match, "away_team_id") ?? "") ?? t("dashboard:competitionFlow.sideBlue")
    const loser = side === "home" ? home : away
    const winner = side === "home" ? away : home
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.node.ffConfirmTitle", { team: loser }),
      description: t("dashboard:competitionFlow.node.wbdConfirm", { winner, loser }),
      confirmLabel: t("dashboard:matches.forfeitConfirm", { team: loser }),
      destructive: true,
    })
    if (!ok) return
    try {
      await forfeitLobby(String(lobby.id), { side })
      notify.success(t("dashboard:competitionFlow.node.forfeited", { team: loser }))
      void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
      void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
    } catch (error) {
      notify.error(error)
    }
  }

  function menuFor(match: Row): RowAction[] {
    const lobby = lobbyForMatch(match)
    const lobbyId = lobby ? String(lobby.id) : idOf(match, "lobby_id")
    const stream = streamUrlOf(match)
    const nodeId = lobby ? lobbyNodeId(lobby) : ""
    const bracketId = lobby ? String(asRecord(lobby.settings)?.bracket_id ?? "") : ""
    const finished = ["completed", "finished", "closed", "forfeit"].includes(
      String(match.status ?? "").toLowerCase(),
    )
    // Open CTA lives on the card; menu only keeps secondary / delicate actions.
    return [
      ...(nodeId
        ? [
            {
              key: "rundown",
              label: t("dashboard:matches.openRundown"),
              href: `${editionBase}/bracket?${bracketId ? `bracket=${bracketId}&` : ""}node=${nodeId}`,
              variant: "outline" as const,
            },
          ]
        : []),
      ...(stream
        ? [{ key: "stream", label: t("dashboard:matches.seeStream"), href: stream, variant: "outline" as const }]
        : []),
      {
        key: "meta",
        label: t("dashboard:matches.meta.edit"),
        onSelect: () => setMetaMatch(match),
        variant: "outline" as const,
        separated: true,
      },
      ...(!finished && lobbyId
        ? [
            {
              key: "ff-home",
              label: t("dashboard:matches.forfeitHome"),
              onSelect: () => void forfeitSide(match, "home"),
              destructive: true,
              separated: true,
            },
            {
              key: "ff-away",
              label: t("dashboard:matches.forfeitAway"),
              onSelect: () => void forfeitSide(match, "away"),
              destructive: true,
            },
          ]
        : []),
    ]
  }

  const filterOptions = {
    division: [
      { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
      ...divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) })),
    ],
    round: roundRows
      .filter((round) => !qualifierRoundIds.has(String(round.id)))
      .map((round) => ({ value: String(round.id), label: labelOf(round) })),
    status: optionValues(allMatches, (row) => String(row.status ?? "")).map((value) => ({
      value,
      label: humanizeOptionLabel(value),
    })),
  }

  return (
    <EditionPageChrome
      title={t("dashboard:matches.title")}
      description={t("dashboard:matches.description")}
    >
      <Stack spacing="loose">
      <EditionOpsNextBanner
        editionId={edition_id}
        edition={(edition.data ?? null) as Row | null}
        editionBase={editionBase}
        stepIds={["qualLobbies", "qualAdvance"]}
      />
      <Tabs
        defaultValue={searchParams.get("generateQuals") === "1" ? "qualifiers" : "matches"}
        onValueChange={() => paging.setPage(1)}
      >
        <TabsList>
          <TabsTrigger value="matches">
            {t("dashboard:matches.tabMatches")} ({allMatches.length})
          </TabsTrigger>
          <TabsTrigger value="qualifiers">
            {t("dashboard:matches.tabQualifiers")} ({qualifierPage.meta.total})
          </TabsTrigger>
        </TabsList>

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
                  onCheckedChange={setAssignedToMe}
                  disabled={!myUserId}
                />
                <span>{t("dashboard:matches.assignedToMe")}</span>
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
              <EmptyState
                title={t("dashboard:competition.emptyMatches")}
                description={t("dashboard:matches.emptyHint")}
              />
            ) : null}
            {matchPage.meta.total > 0 ? <ListCount shown={visibleMatches.length} total={matchPage.meta.total} /> : null}
            {allMatches.length > 0 && visibleMatches.length === 0 ? (
              <EmptyState title={t("dashboard:list.emptyFiltered")}>
                <Button variant="outline" onClick={filters.clear}>
                  {t("dashboard:list.clearFilters")}
                </Button>
              </EmptyState>
            ) : null}

            {groups.map((group) => (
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
              shown={visibleMatches.length}
              disabled={matches.isFetching}
              onPageChange={paging.setPage}
              onLimitChange={paging.setLimit}
            />
          </Stack>
        </TabsContent>

        <TabsContent value="qualifiers">
          <Stack spacing="loose">
            <Text muted>{t("dashboard:competitionFlow.qualifiersHint")}</Text>
            <Toolbar>
              {qualifierRounds.length > 1 ? (
                <EntitySelect
                  size="sm"
                  value={activeQualifierId || null}
                  onValueChange={(next) => setQualifierRoundId(next ?? "")}
                  options={qualifierRounds.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
                  placeholder={t("dashboard:competitionFlow.selectQualifierRound")}
                />
              ) : null}
              <Button size="sm" onClick={() => setLobbyOpen(true)}>
                {t("dashboard:competitionFlow.addLobby")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!activeQualifierId}
                onClick={() => setGenerateOpen(true)}
              >
                {t("dashboard:competitionFlow.generateQualTitle")}
              </Button>
            </Toolbar>

            {qualifierLobbiesQuery.isLoading ? <LoadingState /> : null}
            {!qualifierLobbiesQuery.isLoading && qualifierLobbies.length === 0 ? (
              <EmptyState
                title={t("dashboard:competition.emptyLobbies")}
                description={t("dashboard:competitionFlow.noQualifierLobbies")}
              />
            ) : null}
            <div className="portal-lobby-grid">
              {qualifierLobbies.map((lobby) => {
                const round = roundIdOf(lobby)
                const href = `${lobbyBase}/${lobby.id}`
                const cover = String(lobby.coverUrl ?? lobby.cover_url ?? lobby.mapCover ?? "").trim()
                const mapLabel = String(lobby.mapName ?? lobby.map_name ?? lobby.currentMap ?? lobby.slot ?? "").trim()
                const roster = Array.isArray(lobby.roster)
                  ? lobby.roster
                  : Array.isArray(lobby.players)
                    ? lobby.players
                    : Array.isArray(lobby.participants)
                      ? lobby.participants
                      : []
                const names = roster
                  .map((item) => {
                    if (typeof item === "string") return item
                    if (!item || typeof item !== "object") return ""
                    const rec = item as Row
                    return String(rec.username ?? rec.name ?? rec.osuUsername ?? "").trim()
                  })
                  .filter(Boolean)
                return (
                  <article key={String(lobby.id)} className="portal-lobby-card match-staff-card">
                    <header className="portal-lobby-card__head">
                      <div className="match-staff-card__title-block">
                        <Text style={{ fontWeight: 700 }}>{labelOf(lobby, "Lobby")}</Text>
                        <Text muted>
                          {round ? (roundName.get(round) ?? round) : "—"}
                          {" · "}
                          {lobbyMode(lobby) === "async"
                            ? t("dashboard:competitionFlow.modeAsync")
                            : t("dashboard:competitionFlow.modeSync")}
                          {" · "}
                          <EditionDateTime
                            value={scheduledOf(lobby)}
                            timezone={timezone}
                            options={{ timeStyle: "short" }}
                          />
                        </Text>
                      </div>
                      <StatusChip kind="lobby" status={String(lobby.status ?? "")} />
                    </header>
                    {cover ? (
                      <img className="portal-lobby-card__map" src={cover} alt="" loading="lazy" />
                    ) : (
                      <div className="portal-lobby-card__map" aria-hidden />
                    )}
                    {mapLabel ? <Text>{mapLabel}</Text> : null}
                    {names.length > 0 ? (
                      <div className="portal-lobby-card__roster">
                        {names.map((name) => (
                          <span key={name} className="portal-lobby-card__person">
                            {name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <Button size="sm" render={<Link href={href} />}>
                      {t("dashboard:common.open")}
                    </Button>
                  </article>
                )
              })}
            </div>
            <ListPagination
              page={qualifierPage.meta.page}
              limit={qualifierPage.meta.limit}
              total={qualifierPage.meta.total}
              pages={qualifierPage.meta.pages}
              shown={qualifierLobbies.length}
              disabled={qualifierLobbiesQuery.isFetching}
              onPageChange={paging.setPage}
              onLimitChange={paging.setLimit}
            />
          </Stack>
        </TabsContent>
      </Tabs>
      <CreateQualifierLobbyDialog
        editionId={edition_id}
        roundId={activeQualifierId || undefined}
        roundLabel={
          activeQualifierId && qualifierRounds.length > 1 ? roundName.get(activeQualifierId) : undefined
        }
        open={lobbyOpen}
        onOpenChange={setLobbyOpen}
      />
      <GenerateQualifierLobbiesDialog
        editionId={edition_id}
        roundId={activeQualifierId || undefined}
        roundLabel={
          activeQualifierId && qualifierRounds.length > 1 ? roundName.get(activeQualifierId) : undefined
        }
        open={generateOpen}
        onOpenChange={setGenerateOpen}
      />
      <MatchMetaDialog
        match={metaMatch}
        open={metaMatch != null}
        onOpenChange={(open) => {
          if (!open) setMetaMatch(null)
        }}
        onSaved={() => void qc.invalidateQueries({ queryKey: ["matches", edition_id] })}
      />
      </Stack>
    </EditionPageChrome>
  )
}
