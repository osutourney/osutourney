"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  CountryFlag,
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Stat,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserOsuId,
  rowUserRank,
} from "@/components/entity"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { getPlayer, getTeam, getTeamRecords, listPlayers } from "@/features/dashboard/api"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { RosterScoreStats } from "@/features/stats/roster-score-stats"
import { asPagedList } from "@/lib/paged-list"
import { formatDateTime } from "@/lib/format-date"

type Row = Record<string, unknown>

export default function PlayerDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, player_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    player_id: string
  }>()
  const base = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`

  const bare = useQuery({
    queryKey: ["player", player_id],
    queryFn: () => getPlayer(player_id),
  })
  const listed = useQuery({
    queryKey: ["players", edition_id, "detail-lookup"],
    queryFn: () => listPlayers({ edition_id }),
    enabled: Boolean(edition_id),
  })
  const player = useMemo(() => {
    const fromList = asPagedList<Row>(listed.data).items.find((row) => String(row.id) === player_id)
    if (fromList) return fromList
    return (bare.data as Row | undefined) ?? null
  }, [listed.data, bare.data, player_id])

  const teamId = player
    ? String(player.team_id ?? player.teamId ?? "")
    : ""
  const team = useQuery({
    queryKey: ["team", teamId],
    queryFn: () => getTeam(teamId),
    enabled: Boolean(teamId),
  })
  const records = useQuery({
    queryKey: ["team-records", edition_id],
    queryFn: () => getTeamRecords(edition_id),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })

  const record = useMemo(
    () =>
      teamId
        ? (records.data ?? []).find((row) => String(row.team_id) === teamId) ?? null
        : null,
    [records.data, teamId],
  )
  const divisionId = player
    ? String(player.division_id ?? player.divisionId ?? "")
    : ""
  const divisionLabel = useMemo(() => {
    if (!divisionId) return t("dashboard:rows.unassigned")
    const match = (divisions.data ?? []).find((row) => String((row as Row).id) === divisionId) as
      | Row
      | undefined
    return match ? labelOf(match) : divisionId
  }, [divisions.data, divisionId, t])

  if (bare.isLoading && listed.isLoading) return <LoadingState />

  if (!player) {
    return (
      <EditionPageChrome
        title={t("dashboard:players.detailTitle")}
        crumb={t("dashboard:players.detailTitle")}
        description={t("dashboard:players.detailDescription")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:players.notFound")} />
          <Button variant="outline" render={<Link href={`${base}/players`} />}>
            {t("dashboard:players.backToList")}
          </Button>
        </div>
      </EditionPageChrome>
    )
  }

  const display = rowUserDisplayName(player)
  const avatar = rowUserAvatar(player)
  const country = rowUserCountry(player)
  const osuId = rowUserOsuId(player)
  const joined = player.joinedAt ?? player.joined_at ?? player.createdAt ?? player.created_at
  const teamLabel = team.data
    ? labelOf(team.data as Row)
    : teamId
      ? String(player.team_name ?? teamId)
      : t("dashboard:rows.freeAgent")

  return (
    <EditionPageChrome
      title={display}
      crumb={t("dashboard:players.detailTitle")}
      description={t("dashboard:players.detailDescription")}
      actions={
        <Toolbar className="dash-page__toolbar">
          <StatusChip kind="player" status={String(player.status ?? "registered")} />
          <Button size="sm" variant="ghost" render={<Link href={`${base}/players`} />}>
            {t("dashboard:players.backToList")}
          </Button>
        </Toolbar>
      }
    >
      <div className="dash-page">
        <Stack spacing="loose">
          <Panel>
            <Panel.Body>
              <Toolbar>
                <Avatar size="lg">
                  {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                  <AvatarFallback>{display.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <Stack spacing="tight">
                  <Text style={{ fontWeight: 600, fontSize: "1.25rem" }}>{display}</Text>
                  <Toolbar>
                    {country ? <CountryFlag code={country} /> : null}
                    {osuId ? <Text muted>osu! {osuId}</Text> : null}
                  </Toolbar>
                </Stack>
              </Toolbar>
            </Panel.Body>
          </Panel>

          <div className="page-grid page-grid--cards">
            <Panel variant="glass" tight>
              <Stat label={t("dashboard:rows.rank")} value={rowUserRank(player) ?? "—"} size="sm" />
            </Panel>
            <Panel variant="glass" tight>
              <Stat
                label={t("dashboard:rows.team")}
                value={
                  teamId ? (
                    <Link href={`${base}/teams/${teamId}`}>{teamLabel}</Link>
                  ) : (
                    teamLabel
                  )
                }
                size="sm"
              />
            </Panel>
            <Panel variant="glass" tight>
              <Stat label={t("dashboard:rows.division")} value={divisionLabel} size="sm" />
            </Panel>
            <Panel variant="glass" tight>
              <Stat
                label={t("dashboard:rows.teamRecord")}
                value={record ? `${record.wins}-${record.losses}` : "—"}
                size="sm"
              />
            </Panel>
            <Panel variant="glass" tight>
              <Stat
                label={t("dashboard:rows.currentRound")}
                value={record?.currentRound?.name ?? "—"}
                size="sm"
              />
            </Panel>
            <Panel variant="glass" tight>
              <Stat
                label={t("dashboard:players.joinedAt")}
                value={joined ? formatDateTime(String(joined)) : "—"}
                size="sm"
              />
            </Panel>
          </div>

          <RosterScoreStats editionId={edition_id} playerId={player_id} />
        </Stack>
      </div>
    </EditionPageChrome>
  )
}
