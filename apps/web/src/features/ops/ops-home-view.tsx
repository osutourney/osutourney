"use client"

import {
  FilterBar,
  FilterField,
  Input,
  LoadingState,
  Panel,
  Stack,
  Stat,
  Text,
} from "@osutourney/ui"
import Link from "next/link"
import { DataTable } from "@/components/data-table"
import { ListPagination } from "@/components/list-pagination"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { formatCell } from "@/lib/format-record"
import type { OpsHomePageModel } from "@/features/ops/use-ops-home-page"

export function OpsHomeView({ model }: { model: OpsHomePageModel }) {
  const {
    t,
    q,
    setQ,
    tournamentsPage,
    editionsPage,
    usersPage,
    directory,
    tournamentPage,
    editionPage,
    userPage,
    tournamentRows,
    editionRows,
    userRows,
    stats,
  } = model

  return (
    <OpsPageChrome
      title={t("dashboard:ops.title")}
      description={t("dashboard:ops.description")}
    >
      <div className="page-grid page-grid--cards">
        {stats.map((stat) => (
          <Panel key={stat.label} variant="glass" tight>
            {stat.href ? (
              <Link href={stat.href} className="ops-stat-link">
                <Stat label={stat.label} value={String(stat.value ?? "—")} size="sm" />
              </Link>
            ) : (
              <Stat label={stat.label} value={String(stat.value ?? "—")} size="sm" />
            )}
          </Panel>
        ))}
      </div>

      <FilterBar
        onReset={() => {
          setQ("")
          tournamentsPage.setPage(1)
          editionsPage.setPage(1)
          usersPage.setPage(1)
        }}
      >
        <FilterField>
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              tournamentsPage.setPage(1)
              editionsPage.setPage(1)
              usersPage.setPage(1)
            }}
            placeholder={t("dashboard:ops.directorySearch")}
          />
        </FilterField>
      </FilterBar>

      {directory.isLoading ? <LoadingState /> : null}
      {directory.error ? <Text>{t("dashboard:ops.listLoadFailed")}</Text> : null}

      {!directory.isLoading && !directory.error ? (
        <Stack spacing="loose">
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>
                {t("dashboard:ops.directoryTournaments")} ({tournamentPage.meta.total})
              </Text>
            </Panel.Header>
            <Panel.Body>
              <DataTable
                rows={tournamentRows}
                emptyTitle={t("dashboard:ops.noTournaments")}
                columns={[
                  {
                    key: "name",
                    header: t("dashboard:common.colName"),
                    cell: (row) => formatCell(row.name),
                  },
                  {
                    key: "guild",
                    header: t("dashboard:ops.colGuild"),
                    cell: (row) => formatCell(row.guild_id),
                  },
                  {
                    key: "verified",
                    header: t("dashboard:ops.colVerified"),
                    cell: (row) => (
                      <StatusChip
                        status={row.is_verified ? "verified" : "unverified"}
                      />
                    ),
                  },
                ]}
              />
              <ListPagination
                page={tournamentPage.meta.page}
                limit={tournamentPage.meta.limit}
                total={tournamentPage.meta.total}
                pages={tournamentPage.meta.pages}
                shown={tournamentRows.length}
                disabled={directory.isFetching}
                onPageChange={tournamentsPage.setPage}
                onLimitChange={tournamentsPage.setLimit}
              />
            </Panel.Body>
          </Panel>

          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>
                {t("dashboard:ops.directoryEditions")} ({editionPage.meta.total})
              </Text>
            </Panel.Header>
            <Panel.Body>
              <DataTable
                rows={editionRows}
                emptyTitle={t("dashboard:tournament.emptyEditions")}
                columns={[
                  {
                    key: "name",
                    header: t("dashboard:common.colName"),
                    cell: (row) => formatCell(row.name),
                  },
                  {
                    key: "status",
                    header: t("dashboard:common.colStatus"),
                    cell: (row) => (
                      <StatusChip kind="edition" status={String(row.status ?? "")} />
                    ),
                  },
                  {
                    key: "tournament",
                    header: t("dashboard:ops.statTournaments"),
                    cell: (row) => formatCell(row.tournament_id),
                  },
                ]}
              />
              <ListPagination
                page={editionPage.meta.page}
                limit={editionPage.meta.limit}
                total={editionPage.meta.total}
                pages={editionPage.meta.pages}
                shown={editionRows.length}
                disabled={directory.isFetching}
                onPageChange={editionsPage.setPage}
                onLimitChange={editionsPage.setLimit}
              />
            </Panel.Body>
          </Panel>

          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>
                {t("dashboard:ops.directoryUsers")} ({userPage.meta.total})
              </Text>
            </Panel.Header>
            <Panel.Body>
              <DataTable
                rows={userRows}
                emptyTitle={t("dashboard:ops.noUsers")}
                columns={[
                  {
                    key: "name",
                    header: t("dashboard:ops.colUsername"),
                    cell: (row) =>
                      formatCell(row.discord_name ?? row.osu_name ?? row.username),
                  },
                  {
                    key: "discord",
                    header: t("dashboard:ops.colDiscord"),
                    cell: (row) => formatCell(row.discord_id),
                  },
                  {
                    key: "osu",
                    header: t("dashboard:ops.colOsu"),
                    cell: (row) => formatCell(row.osu_id),
                  },
                ]}
              />
              <ListPagination
                page={userPage.meta.page}
                limit={userPage.meta.limit}
                total={userPage.meta.total}
                pages={userPage.meta.pages}
                shown={userRows.length}
                disabled={directory.isFetching}
                onPageChange={usersPage.setPage}
                onLimitChange={usersPage.setLimit}
              />
            </Panel.Body>
          </Panel>
        </Stack>
      ) : null}
    </OpsPageChrome>
  )
}
