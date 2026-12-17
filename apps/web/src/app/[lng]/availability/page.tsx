"use client"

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
import {
  approveScheduleRequest,
  createScheduleRequest,
  listScheduleRequests,
  rejectScheduleRequest,
} from "@/features/sheets/api"
import { useNotify } from "@/components/notify/toast"
import { CatalogSearch } from "@/components/catalog-search"
import { DataTable } from "@/components/data-table"
import { DateTimeField } from "@/components/datetime-range-field"
import { AvailabilitySchedulePanel } from "@/components/availability-schedule-panel"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EntitySelect } from "@/components/entity-select"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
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
  const [reqKind, setReqKind] = useState("qualifier_join")
  const [reqTeamId, setReqTeamId] = useState("")
  const [reqTeamLabel, setReqTeamLabel] = useState("")
  const [proposedAt, setProposedAt] = useState("")

  const requests = useQuery({
    queryKey: ["schedule-requests", editionId, paging.page, paging.limit],
    queryFn: () =>
      listScheduleRequests(
        editionId
          ? withPageParams({ edition_id: editionId }, paging.page, paging.limit)
          : undefined,
      ),
    enabled: Boolean(editionId),
  })

  const createReq = useMutation({
    mutationFn: () => {
      if (!user?.id) throw new Error(t("settings.signInRequired"))
      if (!editionId) throw new Error(t("dashboard:availability.selectEditionForRequests"))
      return createScheduleRequest({
        edition_id: editionId,
        team_id: reqTeamId || null,
        requested_by: user.id,
        kind: reqKind,
        payload: {
          proposedScheduleAt: proposedAt || undefined,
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
    () => asPagedList<Record<string, unknown>>(requests.data ?? [], paging.limit),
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
                          onValueChange={(next) => setReqKind(next ?? "qualifier_join")}
                          className="availability-request-kind"
                          options={[
                            { value: "qualifier_join", label: t("dashboard:availability.kindQualifierJoin") },
                            { value: "qualifier_propose_lobby", label: t("dashboard:availability.kindProposeLobby") },
                            { value: "qualifier_switch_lobby", label: t("dashboard:availability.kindSwitchLobby") },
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
                        cell: (row) => String(row.kind ?? "—"),
                      },
                      {
                        key: "status",
                        header: t("dashboard:common.status"),
                        cell: (row) => String(row.status ?? "—"),
                      },
                      {
                        key: "team",
                        header: t("dashboard:sheets.teamColumn"),
                        cell: (row) => String(row.team_id ?? row.teamId ?? "—"),
                      },
                    ]}
                    actions={(row) => (
                      <Toolbar>
                        <Button
                          size="sm"
                          onClick={() =>
                            void approveScheduleRequest(Number(row.id))
                              .then(() => {
                                notify.success(t("dashboard:scheduling.approved"))
                                void qc.invalidateQueries({
                                  queryKey: ["schedule-requests"],
                                })
                              })
                              .catch((e) => notify.error(e))
                          }
                        >
                          {t("dashboard:ops.approve")}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            void rejectScheduleRequest(Number(row.id))
                              .then(() => {
                                notify.success(t("dashboard:scheduling.rejected"))
                                void qc.invalidateQueries({
                                  queryKey: ["schedule-requests"],
                                })
                              })
                              .catch((e) => notify.error(e))
                          }
                        >
                          {t("dashboard:ops.reject")}
                        </Button>
                      </Toolbar>
                    )}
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