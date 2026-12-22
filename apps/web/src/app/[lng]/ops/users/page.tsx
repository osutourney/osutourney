"use client"

import {
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stat,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { listOpsUsers } from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsUsersPage() {
  const { t } = useSiteI18n()
  const paging = useListPage()
  const [q, setQ] = useState("")
  const [osuLink, setOsuLink] = useState<string | null>("all")
  const query = useQuery({
    queryKey: ["ops-users", paging.page, paging.limit, q, osuLink],
    queryFn: () =>
      listOpsUsers(
        withPageParams(
          { q, osu: osuLink && osuLink !== "all" ? osuLink : "" },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const rows = allRows

  return (
    <OpsPageChrome
      title={t("dashboard:ops.usersTitle")}
      crumb={t("dashboard:ops.usersTitle")}
      description={t("dashboard:ops.usersDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.statUsers")} value={page.meta.total} size="sm" />
        </Panel>
        <Panel variant="glass" tight>
          <Stat
            label={t("dashboard:ops.showingCount", {
              shown: rows.length,
              total: page.meta.total,
            })}
            value={rows.length}
            size="sm"
          />
        </Panel>
      </div>

      <FilterBar
        onReset={() => {
          setQ("")
          setOsuLink("all")
          paging.setPage(1)
        }}
      >
        <FilterField>
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterSearch")}
          />
        </FilterField>
        <FilterField>
          <EntitySelect
            value={osuLink}
            onValueChange={(value) => {
              setOsuLink(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterOsu")}
            options={[
              { value: "all", label: t("dashboard:ops.filterAll") },
              { value: "linked", label: t("dashboard:ops.osuLinked") },
              { value: "unlinked", label: t("dashboard:ops.osuUnlinked") },
            ]}
          />
        </FilterField>
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.noUsers")}
        emptyDescription={t("dashboard:ops.listEmptyDescription")}
        columns={[
          {
            key: "username",
            header: t("dashboard:ops.colUsername"),
            cell: (row) => formatCell(row.username ?? row.name),
          },
          {
            key: "discord",
            header: t("dashboard:ops.colDiscord"),
            cell: (row) => formatCell(row.discordId ?? row.discord_id),
          },
          {
            key: "osu",
            header: t("dashboard:ops.colOsu"),
            cell: (row) => formatCell(row.osuId ?? row.osu_id),
          },
          {
            key: "country",
            header: t("dashboard:ops.colCountry"),
            cell: (row) => formatCell(row.countryCode ?? row.country_code),
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            cell: (row) => (
              <StatusChip
                status={row.disabled === true ? "inactive" : "active"}
                label={row.disabled === true ? t("dashboard:ops.statusInactive") : undefined}
              />
            ),
          },
          {
            key: "created",
            header: t("dashboard:ops.colWhen"),
            cell: (row) => (
              <Text muted>{formatOpsDate(row.createdAt ?? row.created_at)}</Text>
            ),
          },
        ]}
      />
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={rows.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </OpsPageChrome>
  )
}
