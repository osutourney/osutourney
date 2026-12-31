"use client"

import { StatusChip } from "@/components/status-chip"
import { toEntityId } from "@/lib/public-id"
import type { ScheduleRequestView } from '@osutourney/contracts/read-views';
import "@osutourney/i18n/dashboard"
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { Suspense, useMemo, useState } from "react"
import { RequireAuth } from "@/features/auth/require-auth"
import { useAuth } from "@/features/auth/auth-provider"
import { createUserScheduleRequest, listUserScheduleRequests } from "@/features/sheets/api"
import { useNotify } from "@/components/notify/toast"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { DataTable } from "@/components/data-table"
import { DateTimeField } from "@/components/datetime-range-field"
import { AvailabilitySchedulePanel } from "@/features/sheets/availability-schedule-panel"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EntitySelect } from "@/components/entity-select"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"

export default function AvailabilityPage() {
  return (
    <Suspense fallback={null}>
      <AvailabilityInner />
    </Suspense>
  )
}

function AvailabilityInner() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const { user } = useAuth()
  const qc = useQueryClient()
  const paging = useListPage()
  const [editionId, setEditionId] = useState("")
  const [editionLabel, setEditionLabel] = useState("")
  const [reqKind, setReqKind] = useState("bracket_propose_time")
  const [reqTeamId, setReqTeamId] = useState("")
  const [reqTeamLabel, setReqTeamLabel] = useState("")
  const [proposedAt, setProposedAt] = useState("")

  const requests = useQuery({
    queryKey: ["schedule-requests", editionId],
    queryFn: () => listUserScheduleRequests(editionId),
    enabled: Boolean(editionId),
  })

  const createReq = useMutation({
    mutationFn: () => {
      if (!user?.id) throw new Error(t("settings.signInRequired"))
      if (!editionId) throw new Error(t("dashboard:availability.selectEditionForRequests"))
      if (!proposedAt) throw new Error(t("dashboard:availability.timeRequired"))
      return createUserScheduleRequest({
        edition_id: toEntityId(editionId),
        team_id: reqTeamId ? toEntityId(reqTeamId) : null,
        kind: reqKind,
        payload: {
          schedule_at: proposedAt,
        },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:availability.requestCreated"))
      void qc.invalidateQueries({ queryKey: ["schedule-requests", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const requestPage = useMemo(
    () => asPagedList<ScheduleRequestView>(requests.data ?? [], paging.limit),
    [requests.data, paging.limit],
  )
  const requestRows = requestPage.items

  return (
    <RequireAuth>
      <Stack spacing="loose">
        <PageHeader
          title={t("dashboard:availability.pageTitle")}
          description={t("dashboard:availability.pageDescription")}
        />

        <Tabs defaultValue="mine">
          <TabsList>
            <TabsTrigger value="mine">{t("dashboard:availability.myAvailabilityTab")}</TabsTrigger>
            <TabsTrigger value="requests">{t("dashboard:availability.requestsTab")}</TabsTrigger>
          </TabsList>

          <TabsContent value="mine">
            <AvailabilitySchedulePanel />
          </TabsContent>

          <TabsContent value="requests">
            <Stack spacing="loose">
              <Toolbar>
                <CatalogSearch
                  resource="editions"
                  placeholder={t("dashboard:sheets.filterEdition")}
                  valueLabel={editionLabel}
                  onSelect={(item) => {
                    setEditionId(item.id)
                    setEditionLabel(String(item.label ?? item.name ?? item.id))
                    paging.setPage(1)
                  }}
                />
              </Toolbar>

              {!editionId ? (
                <EmptyState
                  title={t("dashboard:availability.selectEditionForRequests")}
                  description={t("dashboard:availability.selectEditionHint")}
                />
              ) : (
                <>
                  <Panel>
                    <Panel.Header>
                      <Text style={{ fontWeight: 600 }}>
                        {t("dashboard:availability.createRequestTitle")}
                      </Text>
                    </Panel.Header>
                    <Panel.Body>
                      <Toolbar>
                        <EntitySelect
                          value={reqKind}
                          onValueChange={(next) => setReqKind(next ?? "bracket_propose_time")}
                          className="availability-request-kind"
                          options={[
                            { value: "qualifier_propose_lobby", label: t("dashboard:availability.kindProposeLobby") },
                            { value: "bracket_propose_time", label: t("dashboard:availability.kindBracketTime") },
                          ]}
                        />
                        <DateTimeField
                          value={proposedAt}
                          onChange={setProposedAt}
                          aria-label={t("dashboard:availability.proposedTime")}
                          empty={t("common.pickDateTime")}
                        />
                        <CatalogSearch
                          resource="teams"
                          placeholder={t("dashboard:availability.teamOptional")}
                          valueLabel={reqTeamLabel}
                          onSelect={(item) => {
                            setReqTeamId(item.id)
                            setReqTeamLabel(String(item.label ?? item.name ?? item.id))
                          }}
                        />
                        <Button
                          onClick={() => createReq.mutate()}
                          disabled={!editionId}
                          loading={createReq.isPending}
                        >
                          {t("dashboard:common.create")}
                        </Button>
                      </Toolbar>
                    </Panel.Body>
                  </Panel>

                  <DataTable
                    loading={requests.isLoading}
                    rows={requestRows}
                    emptyTitle={t("dashboard:scheduling.empty")}
                    columns={[
                      {
                        key: "kind",
                        header: t("dashboard:availability.requestKind"),
                        cell: (row) => row.type,
                      },
                      {
                        key: "status",
                        header: t("dashboard:common.status"),
                        cell: (row) => (row.status ? <StatusChip status={String(row.status)} /> : "—"),
                      },
                      {
                        key: "team",
                        header: t("dashboard:sheets.teamColumn"),
                        cell: (row) => String(row.team_id ?? "—"),
                      },
                    ]}
                  />
                  <ListPagination
                    page={requestPage.meta.page}
                    limit={requestPage.meta.limit}
                    total={requestPage.meta.total}
                    pages={requestPage.meta.pages}
                    shown={requestRows.length}
                    disabled={requests.isFetching}
                    onPageChange={paging.setPage}
                    onLimitChange={paging.setLimit}
                  />
                </>
              )}
            </Stack>
          </TabsContent>
        </Tabs>
      </Stack>
    </RequireAuth>
  )
}