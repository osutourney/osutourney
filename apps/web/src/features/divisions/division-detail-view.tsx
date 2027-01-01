"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import Link from "next/link"
import { useState } from "react"
import { DataTable } from "@/components/data-table"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { labelOf } from "@/components/resource-list"
import { NEXT_DIVISION_STATUS, memberKey } from "@/features/divisions/division-detail-model"
import { BulkAssignDialog } from "@/features/divisions/bulk-assign-dialog"
import { DivisionFormDialog } from "@/features/divisions/division-form-dialog"
import type { DivisionDetailPageModel } from "@/features/divisions/use-division-detail-page"

export function DivisionDetailView({ model, single }: {
  model: DivisionDetailPageModel
  /** The edition has one division: the page is the competition, with no division nor members. */
  single: boolean
}) {
  const [editing, setEditing] = useState(false)
  const {
    t,
    edition_id,
    division_id,
    filters,
    paging,
    type,
    view,
    canManage,
    selected,
    setSelected,
    assignOpen,
    setAssignOpen,
    setWinner,
    divisions,
    pool,
    divisionRows,
    division,
    poolPage,
    memberCount,
    unassignedCount,
    tabRows,
    refresh,
    confirmWinner,
    changeStatus,
    editionBase,
    memberColumns,
    status,
    confirmed,
    chosenWinner,
    winnerOptions,
    busy,
  } = model

  if (divisions.isLoading) return <LoadingState />
  if (!division) {
    return (
      <EditionPageChrome title={t("dashboard:divisions.title")} crumb={t("dashboard:divisions.notFound")}>
        <EmptyState title={t("dashboard:divisions.notFound")}>
          <Link href={`${editionBase}/divisions`}>
            <Button variant="outline">{t("dashboard:divisions.backToList")}</Button>
          </Link>
        </EmptyState>
      </EditionPageChrome>
    )
  }

  const renderActions = () => {
    if (single) {
      return canManage ? (
        <Button variant="outline" onClick={() => setEditing(true)}>{t("dashboard:divisions.editFormat")}</Button>
      ) : undefined
    }
    return (
      <Toolbar>
        <Link href={`${editionBase}/divisions`}>
          <Button variant="outline">{t("dashboard:divisions.backToList")}</Button>
        </Link>
        <EntitySelect
          size="sm"
          value={type}
          options={[
            { value: "player", label: t("dashboard:divisions.players") },
            { value: "team", label: t("dashboard:divisions.teams") },
          ]}
          onValueChange={(value) => {
            setSelected(new Set())
            filters.set({ type: value === "team" ? "team" : "" })
            paging.setPage(1)
          }}
        />
      </Toolbar>
    )
  }

  return (
    <EditionPageChrome
      title={single ? t("dashboard:nav.competition") : labelOf(division)}
      description={t(single ? "dashboard:divisions.competitionDescription" : "dashboard:divisions.detailDescription")}
      noCrumb={single}
      actions={renderActions()}
    >
      <Stack spacing="loose">
        {canManage ? (
          <Panel>
            <Panel.Body>
              <Toolbar>
                <FormField
                  label={t("dashboard:common.colStatus")}
                  description={t("dashboard:divisions.statusHint")}
                  optionsHelp={Object.keys(NEXT_DIVISION_STATUS).map((value) => ({
                    label: t(`dashboard:divisions.status.${value}`),
                    description: t(`dashboard:divisions.statusHelp.${value}`),
                  }))}
                >
                  <EntitySelect
                    size="sm"
                    value={status}
                    disabled={busy}
                    onValueChange={(next) => void changeStatus(next)}
                    options={[status, ...(NEXT_DIVISION_STATUS[status] ?? [])].map((value) => ({
                      value,
                      label: t(`dashboard:divisions.status.${value}`),
                    }))}
                  />
                </FormField>
                {status !== "pending" ? (
                  <FormField
                    label={t("dashboard:divisions.winner")}
                    description={
                      confirmed
                        ? t("dashboard:divisions.winnerConfirmed")
                        : t("dashboard:divisions.winnerHint")
                    }
                  >
                    <EntitySelect
                      size="sm"
                      value={chosenWinner || null}
                      disabled={confirmed}
                      placeholder={t("dashboard:divisions.winnerSelect")}
                      onValueChange={(value) => setWinner(value ?? "")}
                      options={winnerOptions}
                    />
                  </FormField>
                ) : null}
                {status === "completed" && !confirmed ? (
                  <Button disabled={!chosenWinner || busy} onClick={() => confirmWinner.mutate(chosenWinner)}>
                    {t("dashboard:divisions.confirmWinner")}
                  </Button>
                ) : null}
                <Link href={`${editionBase}/eligibility?division=${division_id}`}>
                  <Button variant="outline">{t("dashboard:divisions.editEligibility")}</Button>
                </Link>
              </Toolbar>
            </Panel.Body>
          </Panel>
        ) : null}

        {single ? null : <Tabs
          value={view}
          onValueChange={(value) => {
            setSelected(new Set())
            filters.set({ view: value === "unassigned" ? "unassigned" : "" })
              paging.setPage(1)
          }}
        >
          <TabsList>
            <TabsTrigger value="members">
              {t("dashboard:divisions.tabMembers")} ({memberCount})
            </TabsTrigger>
            <TabsTrigger value="unassigned">
              {t("dashboard:divisions.tabUnassigned")} ({unassignedCount})
            </TabsTrigger>
          </TabsList>

          <TabsContent value={view}>
            <Stack spacing="loose">
              <ListFilters
                search={filters.values.q}
                onSearchChange={(q) => filters.set({ q })}
                searchPlaceholder={t("dashboard:divisions.searchPlaceholder")}
                activeCount={filters.values.q ? 1 : 0}
                onClear={() => filters.set({ q: "" })}
              />
              <Toolbar>
                <Text muted>{t("dashboard:divisions.selected", { count: String(selected.size) })}</Text>
                <Button disabled={selected.size === 0} onClick={() => setAssignOpen(true)}>
                  {view === "unassigned" ? t("dashboard:divisions.addToDivision") : t("dashboard:divisions.assignSelected")}
                </Button>
              </Toolbar>
              <ListCount shown={tabRows.length} total={poolPage.meta.total} />
              <DataTable
                columns={memberColumns}
                rows={tabRows}
                rowKey={(row) => memberKey(row, type)}
                loading={pool.isLoading}
                error={pool.error ? String(pool.error) : null}
                emptyTitle={
                  view === "unassigned" ? t("dashboard:divisions.emptyPool") : t("dashboard:divisions.emptyDivision")
                }
              />
              <ListPagination
                page={poolPage.meta.page}
                limit={poolPage.meta.limit}
                total={poolPage.meta.total}
                pages={poolPage.meta.pages}
                shown={tabRows.length}
                disabled={pool.isFetching}
                onPageChange={paging.setPage}
                onLimitChange={paging.setLimit}
              />
            </Stack>
          </TabsContent>
        </Tabs>}
      </Stack>

      {single ? (
        <DivisionFormDialog single open={editing} onOpenChange={setEditing} editionId={edition_id} division={division} />
      ) : null}

      <BulkAssignDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        editionId={edition_id}
        type={type}
        keys={[...selected]}
        divisions={divisionRows}
        defaultTarget={view === "unassigned" ? division_id : null}
        onDone={() => {
          setSelected(new Set())
          refresh()
        }}
      />
    </EditionPageChrome>
  )
}
