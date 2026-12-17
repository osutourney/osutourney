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
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { ListPagination } from "@/components/list-pagination"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { getOpsOverview, opsDirectory } from "@/features/ops/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecordArray, formatCell } from "@/lib/format-record"
import { asPagedList } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"

type DirectoryPayload = {
  tournaments?: unknown
  editions?: unknown
  users?: unknown
  meta?: Record<string, { page: number; limit: number; total: number; pages: number }>
}

export default function OpsHomePage() {
  const { lng, t } = useSiteI18n()
  const [q, setQ] = useState("")
  const tournamentsPage = useListPage("tpage")
  const editionsPage = useListPage("epage")
  const usersPage = useListPage("upage")
  const overview = useQuery({ queryKey: ["ops-overview"], queryFn: getOpsOverview })
  const directory = useQuery({
    queryKey: [
      "ops-directory",
      q,
      tournamentsPage.page,
      editionsPage.page,
      usersPage.page,
      tournamentsPage.limit,
    ],
    queryFn: () =>
      opsDirectory(q, {
        page: "1",
        limit: String(tournamentsPage.limit),
        tpage: String(tournamentsPage.page),
        epage: String(editionsPage.page),
        upage: String(usersPage.page),
      }),
  })

  const data = (overview.data ?? {}) as Record<string, unknown>
  const dir = (directory.data ?? {}) as DirectoryPayload
  const tournamentPage = useMemo(
    () => asPagedList(dir.meta?.tournaments ? { items: asRecordArray(dir.tournaments), meta: dir.meta.tournaments } : dir.tournaments, tournamentsPage.limit),
    [dir.meta, dir.tournaments, tournamentsPage.limit],
  )
  const editionPage = useMemo(
    () => asPagedList(dir.meta?.editions ? { items: asRecordArray(dir.editions), meta: dir.meta.editions } : dir.editions, editionsPage.limit),
    [dir.editions, dir.meta, editionsPage.limit],
  )
  const userPage = useMemo(
    () => asPagedList(dir.meta?.users ? { items: asRecordArray(dir.users), meta: dir.meta.users } : dir.users, usersPage.limit),
    [dir.meta, dir.users, usersPage.limit],
  )
  const tournamentRows = tournamentPage.items
  const editionRows = editionPage.items
  const userRows = userPage.items

  const stats: Array<{ label: string; value: unknown; href?: string }> = [
    {
      label: t("dashboard:ops.statTournaments"),
      value: data.tournaments,
      href: `/${lng}/ops/tournaments`,
    },
    {
      label: t("dashboard:ops.statEditions"),
      value: data.editions,
    },
    {
      label: t("dashboard:ops.statOpenRequests"),
      value: data.openRequests ?? data.pending_requests ?? data.requests,
      href: `/${lng}/ops/requests`,
    },
    {
      label: t("dashboard:ops.statActiveMembers"),
      value: data.activeMembers ?? data.members,
      href: `/${lng}/ops/members`,
    },
    {
      label: t("dashboard:ops.statUsers"),
      value: data.users,
      href: `/${lng}/ops/users`,
    },
    {
      label: t("dashboard:ops.statActiveEntitlements"),
      value: data.activeEntitlements ?? data.premium_servers,
      href: `/${lng}/ops/servers`,
    },
    {
      label: t("dashboard:ops.statBillingActions"),
      value: data.billingActions,
      href: `/${lng}/ops/payments`,
    },
  ]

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
                        label={row.is_verified ? "yes" : "no"}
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
