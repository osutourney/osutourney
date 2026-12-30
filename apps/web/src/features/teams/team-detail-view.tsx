"use client"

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
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserRank,
} from "@/components/entity-row-fields"
import { ListPagination } from "@/components/list-pagination"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { patchTeam } from "@/lib/dashboard-api"
import { RosterScoreStats } from "@/features/stats/roster-score-stats"
import Link from "next/link"
import type { TeamDetailPageModel } from "@/features/teams/use-team-detail-page"

export function TeamDetailView({ model }: { model: TeamDetailPageModel }) {
  const {
    t,
    edition_id,
    team_id,
    base,
    notify,
    feedback,
    qc,
    paging,
    name,
    setName,
    query,
    players,
    rosterPage,
    roster,
    record,
    playerNameById,
    save,
  } = model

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
    roster.find((player) => String(player.user_id) === captainId) ??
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
                          (String(player.user_id) === captainId ||
                            String(player.id) === captainId)
                        const isReserve = player.isReserve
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
