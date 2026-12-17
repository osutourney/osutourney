"use client"

import {
  Button,
  EmptyState,
  Heading,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { ListPagination } from "@/components/list-pagination"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import {
  getSiteEdition,
  getSitePlayer,
  getSiteTeam,
  getSiteCompetition,
  listSiteEditionPlayers,
  listSiteEditionTeams,
} from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { resolveTournamentTimezone } from "@/lib/tournament-timezone"
import {
  asRows,
  idOf,
  playerAvatar,
  playerCountry,
  playerName,
  playerOsuId,
  teamLogo,
  teamName,
  type PortalRow,
} from "./portal-data"
import { PortalMatchSchedule } from "./portal-match-schedule"
import { PortalRosterList, PortalTeamHero } from "./portal-team-card"
import { PortalAvatar } from "./portal-team-mark"
import "./portal-cards.css"

function PortalPlayerHero({
  lng,
  player,
  team,
}: {
  lng: string
  player: PortalRow
  team: PortalRow | undefined
}) {
  const { t } = useSiteI18n(lng)
  const name = playerName(player)
  const country = playerCountry(player)
  const osuId = playerOsuId(player)
  const facts: Array<{ label: string; value: string }> = []
  if (player.rank != null) facts.push({ label: t("edition.seedRank"), value: `#${String(player.rank)}` })
  if (country) facts.push({ label: t("edition.teamCountry"), value: country })
  if (team) facts.push({ label: t("edition.standingsTeam"), value: teamName(team) })

  return (
    <Panel variant="glass">
      <Panel.Body>
        <div className="portal-team-hero">
          <PortalAvatar name={name} src={playerAvatar(player)} size="lg" />
          <Stack spacing="tight">
            <span className="portal-person__roles">
              {player.status ? <StatusChip kind="player" status={String(player.status)} /> : null}
              {player.isReserve ? (
                <StatusChip kind="player" status="pending" label={t("edition.teamReserve")} />
              ) : null}
            </span>
            <Heading level={3}>{name}</Heading>
            {osuId ? (
              <Button
                size="sm"
                variant="outline"
                render={<a href={`https://osu.ppy.sh/users/${osuId}`} target="_blank" rel="noreferrer" />}
              >
                {t("edition.openOsu")}
              </Button>
            ) : null}
            {team ? (
              <span className="portal-person__meta">
                <PortalAvatar name={teamName(team)} src={teamLogo(team)} />
                <span>{teamName(team)}</span>
              </span>
            ) : null}
          </Stack>
          <div className="portal-team-hero__facts">
            {facts.map((fact) => (
              <div key={fact.label} className="portal-team-hero__fact">
                <span className="portal-team-hero__fact-label">{fact.label}</span>
                <strong>{fact.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </Panel.Body>
    </Panel>
  )
}

function matchTeamIds(matches: PortalRow[]): string {
  const ids = new Set<string>()
  for (const match of matches) {
    const home = idOf(match.home_team_id)
    const away = idOf(match.away_team_id)
    if (home) ids.add(home)
    if (away) ids.add(away)
  }
  return [...ids].join(",")
}

function PortalTeamDetailBody({
  lng,
  tournamentId,
  editionId,
  team,
}: {
  lng: string
  tournamentId: string
  editionId: string
  team: Record<string, unknown>
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const teamId = idOf(team.id)
  const rosterPaging = useListPage()
  const matchPaging = useListPage("mpage")

  const playersQuery = useQuery({
    queryKey: ["site-players", editionId, "team", teamId, rosterPaging.page, rosterPaging.limit],
    queryFn: () =>
      listSiteEditionPlayers(
        editionId,
        withPageParams({ team_ids: teamId }, rosterPaging.page, rosterPaging.limit),
      ),
    enabled: Boolean(teamId),
  })
  const matchesQuery = useQuery({
    queryKey: ["site-matches", editionId, "team", teamId, matchPaging.page, matchPaging.limit],
    queryFn: () =>
      getSiteCompetition(
        editionId,
        "matches",
        withPageParams({ team: teamId }, matchPaging.page, matchPaging.limit),
      ),
    enabled: Boolean(teamId),
  })
  const roundsQuery = useQuery({
    queryKey: ["site-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId, "rounds"),
  })
  const editionQuery = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
  })

  const rosterPage = asPagedList(playersQuery.data, rosterPaging.limit)
  const matchPage = asPagedList(matchesQuery.data, matchPaging.limit)
  const roster = rosterPage.items
  const matches = matchPage.items
  const opponentIds = useMemo(() => matchTeamIds(matches), [matches])

  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId, "ids", opponentIds],
    queryFn: () => listSiteEditionTeams(editionId, { ids: opponentIds }),
    enabled: Boolean(opponentIds),
  })

  const timeZone = resolveTournamentTimezone(
    undefined,
    asRecord(editionQuery.data?.settings),
  )

  return (
    <Stack spacing="loose">
      <PortalTeamHero lng={lng} team={team} playerCount={rosterPage.meta.total} />

      <Stack spacing="tight">
        <Heading level={3}>{t("edition.teamRoster")}</Heading>
        {playersQuery.isLoading && !playersQuery.data ? (
          <LoadingState>{t("common.loading")}</LoadingState>
        ) : roster.length === 0 ? (
          <Text muted>{t("edition.teamRosterEmpty")}</Text>
        ) : (
          <PortalRosterList
            lng={lng}
            roster={roster}
            captainUserId={idOf(team.captain_id)}
            playerBase={`${base}/players`}
          />
        )}
        <ListPagination
          page={rosterPage.meta.page}
          limit={rosterPage.meta.limit}
          total={rosterPage.meta.total}
          pages={rosterPage.meta.pages}
          shown={roster.length}
          disabled={playersQuery.isFetching}
          onPageChange={rosterPaging.setPage}
          onLimitChange={rosterPaging.setLimit}
        />
      </Stack>

      {matchPage.meta.total > 0 ? (
        <Stack spacing="tight">
          <Heading level={3}>{t("edition.teamMatches")}</Heading>
          <PortalMatchSchedule
            lng={lng}
            baseHref={base}
            matches={matches}
            teams={asRows(teamsQuery.data)}
            rounds={asRows(roundsQuery.data)}
            editionSettings={editionQuery.data?.settings}
            timeZone={timeZone}
          />
          <ListPagination
            page={matchPage.meta.page}
            limit={matchPage.meta.limit}
            total={matchPage.meta.total}
            pages={matchPage.meta.pages}
            shown={matches.length}
            disabled={matchesQuery.isFetching}
            onPageChange={matchPaging.setPage}
            onLimitChange={matchPaging.setLimit}
          />
        </Stack>
      ) : null}
    </Stack>
  )
}

function PortalPlayerDetailBody({
  lng,
  tournamentId,
  editionId,
  player,
}: {
  lng: string
  tournamentId: string
  editionId: string
  player: Record<string, unknown>
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const teamId = idOf(player.team_id)
  const matchPaging = useListPage("mpage")

  const teamQuery = useQuery({
    queryKey: ["site-team", teamId],
    queryFn: () => getSiteTeam(teamId),
    enabled: Boolean(teamId),
  })
  const matchesQuery = useQuery({
    queryKey: ["site-matches", editionId, "team", teamId, matchPaging.page, matchPaging.limit],
    queryFn: () =>
      getSiteCompetition(
        editionId,
        "matches",
        withPageParams({ team: teamId }, matchPaging.page, matchPaging.limit),
      ),
    enabled: Boolean(teamId),
  })
  const roundsQuery = useQuery({
    queryKey: ["site-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId, "rounds"),
  })
  const editionQuery = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
  })

  const matchPage = asPagedList(matchesQuery.data, matchPaging.limit)
  const matches = matchPage.items
  const opponentIds = useMemo(() => matchTeamIds(matches), [matches])
  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId, "ids", opponentIds],
    queryFn: () => listSiteEditionTeams(editionId, { ids: opponentIds }),
    enabled: Boolean(opponentIds),
  })

  const team = teamQuery.data as PortalRow | undefined
  const timeZone = resolveTournamentTimezone(
    undefined,
    asRecord(editionQuery.data?.settings),
  )

  return (
    <Stack spacing="loose">
      <PortalPlayerHero lng={lng} player={player} team={team} />
      {teamId ? (
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`${base}/teams/${teamId}`} />}
        >
          {t("edition.teams")}
          {team ? `: ${teamName(team)}` : ""}
        </Button>
      ) : null}
      {matchPage.meta.total > 0 ? (
        <Stack spacing="tight">
          <Heading level={3}>{t("edition.teamMatches")}</Heading>
          <PortalMatchSchedule
            lng={lng}
            baseHref={base}
            matches={matches}
            teams={asRows(teamsQuery.data)}
            rounds={asRows(roundsQuery.data)}
            editionSettings={editionQuery.data?.settings}
            timeZone={timeZone}
          />
          <ListPagination
            page={matchPage.meta.page}
            limit={matchPage.meta.limit}
            total={matchPage.meta.total}
            pages={matchPage.meta.pages}
            shown={matches.length}
            disabled={matchesQuery.isFetching}
            onPageChange={matchPaging.setPage}
            onLimitChange={matchPaging.setLimit}
          />
        </Stack>
      ) : null}
    </Stack>
  )
}

export function PortalEntityDetail({
  lng,
  tournamentId,
  editionId,
  kind,
  entityId,
  initial,
}: {
  lng: string
  tournamentId: string
  editionId: string
  kind: "team" | "player"
  entityId: string
  initial?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const listHref = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/${kind === "team" ? "teams" : "players"}`
  const query = useQuery({
    queryKey: [`site-${kind}`, entityId],
    queryFn: () => (kind === "team" ? getSiteTeam(entityId) : getSitePlayer(entityId)),
    initialData: initial ?? undefined,
  })

  if (query.isLoading && !query.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const data = query.data
  if (!data) {
    return (
      <EmptyState
        title={t("edition.notFound")}
        description={
          <Link href={listHref}>{t("common.back")}</Link>
        }
      />
    )
  }

  const title = kind === "team" ? t("edition.teams") : t("edition.players")

  return (
    <Stack spacing="loose">
      <PageHeader
        title={labelOf(data)}
        description={title}
        actions={
          <Button size="sm" variant="outline" render={<Link href={listHref} />}>
            {t("common.back")}
          </Button>
        }
      />
      {kind === "team" ? (
        <PortalTeamDetailBody
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          team={data}
        />
      ) : (
        <PortalPlayerDetailBody
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          player={data}
        />
      )}
    </Stack>
  )
}
