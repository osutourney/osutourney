"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  CountryFlag,
  EmptyState,
  Input,
  LoadingState,
  Panel,
  Stack,
  Stat,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { FormField } from "@/components/form-field"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserRank,
} from "@/components/entity-row-fields"
import { ListPagination } from "@/components/list-pagination"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import {
  getTeam,
  getTeamRecords,
  listPlayers,
  patchTeam,
} from "@/features/dashboard/api"
import { RosterScoreStats } from "@/features/stats/roster-score-stats"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

type Row = Record<string, unknown>

export default function TeamDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, team_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    team_id: string
  }>()
  const base = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const paging = useListPage()
  const [name, setName] = useState("")

  const query = useQuery({
    queryKey: ["team", team_id],
    queryFn: () => getTeam(team_id),
  })
  const players = useQuery({
    queryKey: ["players", edition_id, "team", team_id, paging.page, paging.limit],
    queryFn: () =>
      listPlayers(
        withPageParams(
          {
            edition_id,
            team: team_id,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const records = useQuery({
    queryKey: ["team-records", edition_id],
    queryFn: () => getTeamRecords(edition_id),
  })
  const rosterPage = asPagedList<Row>(players.data, paging.limit)
  const roster = rosterPage.items
  const record = useMemo(
    () => (records.data ?? []).find((row) => String(row.team_id) === team_id) ?? null,
    [records.data, team_id],
  )
  const playerNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const player of roster) {
      map.set(String(player.id), rowUserDisplayName(player))
    }
    return map
  }, [roster])

  useEffect(() => {
    if (!query.data) return
    const row = query.data as Record<string, unknown>
    setName(String(row.name ?? ""))
  }, [query.data])

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])

  const save = useMutation({
    mutationFn: () => patchTeam(team_id, { name: name.trim() }),
    onSuccess: () => {
      notify.success(t("dashboard:teams.saved"))
      void qc.invalidateQueries({ queryKey: ["team", team_id] })
      void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
    },
    onError: (e) => notify.error(e),
  })

  if (query.isLoading) return <LoadingState />

  if (query.isError || !query.data) {
    return (
      <EditionPageChrome
        title={t("dashboard:teams.detailTitle")}
        crumb={t("dashboard:teams.detailTitle")}
        description={t("dashboard:teams.detailDescription")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:teams.notFound")} />
          <Button variant="outline" render={<Link href={`${base}/teams`} />}>
            {t("dashboard:teams.backToList")}
          </Button>
        </div>
      </EditionPageChrome>
    )
  }

  const row = query.data as Record<string, unknown>
  const captainId = String(row.captain_id ?? row.captainId ?? "")
  const captainPlayer =
    roster.find((player) => String(player.user_id ?? player.userId ?? "") === captainId) ??
    roster.find((player) => String(player.id) === captainId) ??
    null
  const captainLabel = captainPlayer
    ? rowUserDisplayName(captainPlayer)
    : captainId || "—"

  return (
    <EditionPageChrome
      title={labelOf(row)}
      crumb={t("dashboard:teams.detailTitle")}
      description={t("dashboard:teams.detailDescription")}
      actions={
        <Toolbar className="dash-page__toolbar">
          <StatusChip kind="team" status={String(row.status ?? "active")} />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void (async () => {
                const next = await feedback.prompt({
                  title: t("dashboard:common.rename"),
                  defaultValue: name,
                })
                if (!next) return
                setName(next)
                const done = notify.pending(t("dashboard:common.renaming"))
                try {
                  await patchTeam(team_id, { name: next })
                  done()
                  notify.success(t("dashboard:common.renamed"))
                  void qc.invalidateQueries({ queryKey: ["team", team_id] })
                } catch (e) {
                  done()
                  notify.error(e)
                }
              })()
            }}
          >
            {t("dashboard:common.rename")}
          </Button>
          <Button size="sm" variant="ghost" render={<Link href={`${base}/teams`} />}>
            {t("dashboard:teams.backToList")}
          </Button>
        </Toolbar>
      }
    >
      <div className="dash-page">
        <Stack spacing="loose">
          <div className="page-grid page-grid--cards">
            <Panel variant="glass" tight>
              <Stat label={t("dashboard:teams.rosterCount")} value={rosterPage.meta.total} size="sm" />
            </Panel>
            <Panel variant="glass" tight>
              <Stat label={t("dashboard:teams.captain")} value={captainLabel} size="sm" />
            </Panel>
            <Panel variant="glass" tight>
              <Stat
                label={t("dashboard:rows.record")}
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
          </div>

          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:teams.identity")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Toolbar className="dash-page__toolbar">
                <FormField
                  label={t("dashboard:common.name")}
                  description={t("dashboard:teams.teamNameHint")}
                >
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </FormField>
                <Button disabled={!name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
                  {t("dashboard:common.save")}
                </Button>
              </Toolbar>
            </Panel.Body>
          </Panel>

          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:teams.roster")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="tight">
                <DataTable
                  loading={players.isLoading}
                  rows={roster}
                  emptyTitle={t("dashboard:teams.rosterEmpty")}
                  columns={[
                    {
                      key: "name",
                      header: t("dashboard:common.colPlayer"),
                      cell: (player) => {
                        const display = rowUserDisplayName(player)
                        const avatar = rowUserAvatar(player)
                        const country = rowUserCountry(player)
                        const isCaptain =
                          captainId !== "" &&
                          (String(player.user_id ?? player.userId ?? "") === captainId ||
                            String(player.id) === captainId)
                        const isReserve = player.isReserve === true || player.is_reserve === true
                        return (
                          <Toolbar>
                            <Avatar size="sm">
                              {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                              <AvatarFallback>{display.slice(0, 2).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            {country ? <CountryFlag code={country} /> : null}
                            <Link href={`${base}/players/${String(player.id)}`}>{display}</Link>
                            {isCaptain ? <Badge>{t("dashboard:teams.captain")}</Badge> : null}
                            {isReserve ? <Badge variant="outline">{t("dashboard:rows.reserve")}</Badge> : null}
                          </Toolbar>
                        )
                      },
                    },
                    {
                      key: "rank",
                      header: t("dashboard:rows.rank"),
                      cell: (player) => rowUserRank(player) ?? "—",
                    },
                    {
                      key: "status",
                      header: t("dashboard:common.colStatus"),
                      cell: (player) => (
                        <StatusChip kind="player" status={String(player.status ?? "registered")} />
                      ),
                    },
                  ]}
                />
                <ListPagination
                  page={rosterPage.meta.page}
                  limit={rosterPage.meta.limit}
                  total={rosterPage.meta.total}
                  pages={rosterPage.meta.pages}
                  shown={roster.length}
                  disabled={players.isFetching}
                  onPageChange={paging.setPage}
                  onLimitChange={paging.setLimit}
                />
              </Stack>
            </Panel.Body>
          </Panel>

          <RosterScoreStats
            editionId={edition_id}
            teamId={team_id}
            playerName={(id) => playerNameById.get(id) ?? id}
          />
        </Stack>
      </div>
    </EditionPageChrome>
  )
}
