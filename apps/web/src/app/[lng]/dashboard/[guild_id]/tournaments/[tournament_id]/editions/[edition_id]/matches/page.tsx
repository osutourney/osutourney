"use client"

import type { RoundView, LobbyView, MatchListItemView } from '@osutourney/contracts'
import { Stack, Tabs, TabsList, TabsTrigger } from '@osutourney/ui';
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { readMatchMeta } from "@osutourney/contracts"
import { MatchMetaDialog } from "@/components/match-meta-dialog"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { CreateQualifierLobbyDialog } from "@/features/competition/create-qualifier-lobby-dialog"
import { GenerateQualifierLobbiesDialog } from "@/features/competition/generate-qualifier-lobbies-dialog"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDiscordId,
  rowUserDisplayName,
} from "@/components/entity-row-fields"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { statusText } from '@/components/status-chip';
import {
  forfeitLobby,
  listLobbies,
  listMatches,
  listRounds,
} from "@/features/competition/api"
import { lobbyNodeId } from '@/features/competition/node-utils';
import { useAuth } from "@/features/auth/auth-provider"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { getEdition, listPlayers, listStaff, listTeams } from "@/features/dashboard/api"
import { asRecordArray } from "@/lib/format-record"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { groupPlayersByTeam, playerAvatar, playerCountry, sortRoster, teamLogo } from '@/features/site/portal-data';
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { groupByDate } from '@/lib/group-by-date';
import { UNASSIGNED } from "@/lib/list-filters"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { isQualifierRound } from "@/lib/round-kind"
import { useUrlFilters } from "@/lib/use-url-filters"
import "@/features/site/portal-cards.css"
import { type Row, idOf, scheduledOf } from '../../../../../../../../../features/matches/match-rows';
import { MatchesListTab } from '../../../../../../../../../features/matches/matches-list-tab';
import { MatchesStaffTab } from '../../../../../../../../../features/matches/matches-staff-tab';

const FILTER_KEYS = ["q", "division", "round", "status"] as const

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

  const roundRows = useMemo(() => asPagedList<RoundView>(rounds.data, paging.limit).items, [rounds.data, paging.limit])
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
  const myUserId = user?.id ? String(user.id) : ""
  const matches = useQuery({
    queryKey: ["matches", edition_id, paging.page, paging.limit, filters.values, [...qualifierRoundIds].join(","), assignedToMe],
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
            staff: assignedToMe ? myUserId : "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const matchPage = useMemo(() => asPagedList<MatchListItemView>(matches.data, paging.limit), [matches.data, paging.limit])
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
  const lobbyRows = useMemo(() => asPagedList<LobbyView>(lobbies.data, paging.limit).items, [lobbies.data, paging.limit])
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
    () => asPagedList<LobbyView>(qualifierLobbiesQuery.data, paging.limit),
    [qualifierLobbiesQuery.data, paging.limit],
  )
  /** Bracket / head-to-head matches only — qualifier lobbies live on the Qualifiers tab. */
  const allMatches = matchPage.items

  const groups = useMemo(
    () =>
      groupByDate(
        [...allMatches].sort((a, b) =>
          String(scheduledOf(a) ?? "").localeCompare(String(scheduledOf(b) ?? "")),
        ),
        scheduledOf,
      ),
    [allMatches],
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
    status: (Array.isArray(matchPage.meta.facets?.statuses) ? matchPage.meta.facets.statuses : []).map((value) => ({
      value: String(value),
      label: statusText(t, "match", String(value)),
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
            {t("dashboard:matches.tabMatches")} ({matchPage.meta.total})
          </TabsTrigger>
          <TabsTrigger value="qualifiers">
            {t("dashboard:matches.tabQualifiers")} ({qualifierPage.meta.total})
          </TabsTrigger>
        </TabsList>

        <MatchesListTab
          filters={filters}
          t={t}
          showDivision={showDivision}
          filterOptions={filterOptions}
          assignedToMe={assignedToMe}
          setAssignedToMe={setAssignedToMe}
          paging={paging}
          myUserId={myUserId}
          matches={matches}
          allMatches={allMatches}
          matchPage={matchPage}
          groups={groups}
          timezone={timezone}
          roundSettings={roundSettings}
          edition={edition}
          teamById={teamById}
          sideMark={sideMark}
          teamName={teamName}
          lobbyForMatch={lobbyForMatch}
          roundName={roundName}
          lobbyBase={lobbyBase}
          menuFor={menuFor}
          staffByUserId={staffByUserId}
          qc={qc}
          edition_id={edition_id}
        />

        <MatchesStaffTab
          t={t}
          qualifierRounds={qualifierRounds}
          activeQualifierId={activeQualifierId}
          setQualifierRoundId={setQualifierRoundId}
          setLobbyOpen={setLobbyOpen}
          setGenerateOpen={setGenerateOpen}
          qualifierLobbiesQuery={qualifierLobbiesQuery}
          qualifierLobbies={qualifierLobbies}
          lobbyBase={lobbyBase}
          roundName={roundName}
          timezone={timezone}
          qualifierPage={qualifierPage}
          paging={paging}
        />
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
