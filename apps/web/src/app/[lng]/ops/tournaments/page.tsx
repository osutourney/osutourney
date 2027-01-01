"use client"

import type { OpsTournamentView } from '@osutourney/contracts/read-views';
import {
  EmptyState,
  FilterBar,
  FilterField,
  Input,
  LoadingState,
  Panel,
  Stat,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { TournamentSummaryCard } from "@/features/dashboard/tournament-summary-card"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { listOpsTournaments } from "@/features/ops/api"

const VERIFIED_PARAM = new Map<string | null, string>([
  ["verified", "yes"],
  ["unverified", "no"],
])

export default function OpsTournamentsPage() {
  const { lng, t } = useSiteI18n()
  const paging = useListPage()
  const [q, setQ] = useState("")
  const [verified, setVerified] = useState<string | null>("all")
  const query = useQuery({
    queryKey: ["ops-tournaments", paging.page, paging.limit, q, verified],
    queryFn: () =>
      listOpsTournaments(
        withPageParams(
          {
            q: q.trim(),
            verified: VERIFIED_PARAM.get(verified) ?? "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList<OpsTournamentView>(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const rows = allRows

  return (
    <OpsPageChrome
      title={t("dashboard:ops.tournamentsTitle")}
      crumb={t("dashboard:ops.tournamentsTitle")}
      description={t("dashboard:ops.tournamentsDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.statTournaments")} value={page.meta.total} size="sm" />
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
          setVerified("all")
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
            value={verified}
            onValueChange={(value) => {
              setVerified(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterVerified")}
            options={[
              { value: "all", label: t("dashboard:ops.filterAll") },
              { value: "verified", label: t("dashboard:ops.verifiedOnly") },
              { value: "unverified", label: t("dashboard:ops.unverifiedOnly") },
            ]}
          />
        </FilterField>
      </FilterBar>

      {query.isLoading ? <LoadingState /> : null}
      {query.error ? <Text>{t("dashboard:ops.listLoadFailed")}</Text> : null}
      {!query.isLoading && !query.error && rows.length === 0 ? (
        <EmptyState
          title={t("dashboard:ops.noTournaments")}
          description={t("dashboard:ops.listEmptyDescription")}
        />
      ) : null}
      <div className="page-grid page-grid--cards">
        {rows.map((row) => (
          <TournamentSummaryCard
            key={String(row.id)}
            card={row}
            href={`/${lng}/ops/tournaments/${row.id}`}
          />
        ))}
      </div>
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
