"use client"

import {
  Button,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { MatchInspectPanel } from "@/components/match-inspect-panel"
import { PublicMatchRundown } from "@/components/public-match-rundown"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import {
  getSiteCompetition,
  getSiteEdition,
  getSiteMatch,
  getSiteMatchScores,
  getSiteMatchTeamScores,
  listSiteEditionTeams,
} from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { MatchMetaChips } from "@/features/site/match-meta-chips"
import {
  asRows,
  idOf,
  indexById,
  matchDisplayMeta,
  matchScores,
  teamLogo,
  teamName,
} from "@/features/site/portal-data"
import { PortalTeamMark } from "@/features/site/portal-team-mark"
import "@/components/shells/portal-modules.css"
import "@/features/site/portal-cards.css"

export function PublicMatchDetailClient({
  lng,
  tournamentId,
  editionId,
  matchId,
  initialMatch,
  initialTeamScores,
  initialMapScores,
}: {
  lng: string
  tournamentId: string
  editionId: string
  matchId: string
  initialMatch?: Record<string, unknown> | null
  initialTeamScores?: unknown[] | null
  initialMapScores?: unknown[] | null
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`

  useEditionRealtime(
    editionId,
    ["site-match", "site-match-team-scores", "site-match-scores", "site-matches"],
    ["match", "lobby"],
  )

  const matchQuery = useQuery({
    queryKey: ["site-match", matchId],
    queryFn: () => getSiteMatch(matchId),
    initialData: initialMatch ?? undefined,
  })
  const editionQuery = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
  })
  const roundsQuery = useQuery({
    queryKey: ["site-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId, "rounds"),
  })
  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId],
    queryFn: () => listSiteEditionTeams(editionId),
  })
  const teamScores = useQuery({
    queryKey: ["site-match-team-scores", matchId],
    queryFn: () => getSiteMatchTeamScores(matchId),
    initialData: initialTeamScores ?? undefined,
  })
  const mapScores = useQuery({
    queryKey: ["site-match-scores", matchId],
    queryFn: () => getSiteMatchScores(matchId),
    initialData: initialMapScores ?? undefined,
  })

  const match = matchQuery.data
  const teams = useMemo(() => indexById(asRows(teamsQuery.data)), [teamsQuery.data])
  const homeId = idOf(match?.home_team_id)
  const awayId = idOf(match?.away_team_id)
  const winnerId = idOf(match?.winner_team_id)
  const home = homeId ? teams.get(homeId) : undefined
  const away = awayId ? teams.get(awayId) : undefined
  const scores = match ? matchScores(match) : { home: null, away: null }
  const roundId = idOf(match?.round_id ?? match?.roundId)
  const roundRow = useMemo(() => {
    if (!roundId) return null
    return asRows(roundsQuery.data).find((row) => idOf(row.id) === roundId) ?? null
  }, [roundsQuery.data, roundId])
  const meta = match
    ? matchDisplayMeta(match, {
        roundSettings: roundRow?.settings,
        editionSettings: editionQuery.data?.settings,
      })
    : null
  const title =
    homeId || awayId
      ? `${teamName(home, homeId) || t("edition.scheduleTbd")} vs ${teamName(away, awayId) || t("edition.scheduleTbd")}`
      : match
        ? labelOf(match, t("common.match"))
        : t("common.match")
  const lobbyId = String(match?.lobby_id ?? match?.lobbyId ?? "")
  const rundown =
    match?.draft ??
    match?.rundown ??
    (match?.statistics && typeof match.statistics === "object" ? match.statistics : null)

  const loading =
    (matchQuery.isLoading && !match) ||
    (teamScores.isLoading && !teamScores.data) ||
    (mapScores.isLoading && !mapScores.data)

  return (
    <Stack spacing="loose" className="portal-match-detail">
      <PageHeader
        title={title}
        description={t("edition.matchDetailDescription")}
        actions={
          <Toolbar>
            <Button size="sm" variant="outline" render={<Link href={`${base}/matches`} />}>
              {t("edition.matches")}
            </Button>
            <Button size="sm" variant="ghost" render={<Link href={base} />}>
              {t("edition.portal")}
            </Button>
            {lobbyId ? (
              <Button size="sm" variant="ghost" render={<Link href={`${base}/lobbies`} />}>
                {t("edition.lobbies")}
              </Button>
            ) : null}
            {meta?.streamUrl ? (
              <Button
                size="sm"
                render={<a href={meta.streamUrl} target="_blank" rel="noreferrer" />}
              >
                {t("edition.matchWatch")}
              </Button>
            ) : null}
          </Toolbar>
        }
      />
      {matchQuery.error ? (
        <Text className="toast--error">{t("edition.matchLoadFailed")}</Text>
      ) : null}
      {loading ? <LoadingState /> : null}
      {match ? (
        <Stack spacing="loose">
          <Panel variant="glass" className="portal-match-detail__panel">
            <Panel.Body>
              <div className="portal-match-hero">
                <div className="portal-match-hero__sides">
                  <div>
                    <span className="portal-match-row__side-tag">{t("edition.sideRed")}</span>
                    <PortalTeamMark
                      name={homeId ? teamName(home, homeId) : t("edition.scheduleTbd")}
                      logo={teamLogo(home)}
                      winner={Boolean(winnerId) && winnerId === homeId}
                      muted={!homeId}
                    />
                  </div>
                  <span className="portal-match-hero__score">
                    <span>{scores.home ?? "–"}</span>
                    <span className="portal-match-hero__sep" aria-hidden>
                      –
                    </span>
                    <span>{scores.away ?? "–"}</span>
                  </span>
                  <div style={{ textAlign: "end" }}>
                    <span className="portal-match-row__side-tag">{t("edition.sideBlue")}</span>
                    <PortalTeamMark
                      name={awayId ? teamName(away, awayId) : t("edition.scheduleTbd")}
                      logo={teamLogo(away)}
                      winner={Boolean(winnerId) && winnerId === awayId}
                      muted={!awayId}
                    />
                  </div>
                </div>
                <Toolbar>
                  {match.status ? <StatusChip kind="match" status={String(match.status)} /> : null}
                  {meta ? <MatchMetaChips lng={lng} meta={meta} /> : null}
                </Toolbar>
              </div>
            </Panel.Body>
          </Panel>

          <div className="portal-match-detail__grid">
            {rundown ? (
              <PublicMatchRundown
                draftRaw={rundown}
                homeLabel={homeId ? teamName(home, homeId) : t("edition.sideRed")}
                awayLabel={awayId ? teamName(away, awayId) : t("edition.sideBlue")}
                homeId={homeId || undefined}
                awayId={awayId || undefined}
                mapScores={mapScores.data}
              />
            ) : (
              <Panel variant="glass" className="portal-match-detail__panel">
                <Panel.Body>
                  <Text muted>{t("edition.matchRundownEmpty")}</Text>
                </Panel.Body>
              </Panel>
            )}
            <Panel variant="glass" className="portal-match-detail__panel portal-match-detail__panel--wide">
              <Panel.Header>
                <Text style={{ fontWeight: 600 }}>{t("edition.matchScores")}</Text>
              </Panel.Header>
              <Panel.Body>
                <MatchInspectPanel
                  match={match}
                  teamScores={teamScores.data}
                  mapScores={mapScores.data}
                  loading={teamScores.isLoading || mapScores.isLoading}
                />
              </Panel.Body>
            </Panel>
          </div>
        </Stack>
      ) : null}
    </Stack>
  )
}
