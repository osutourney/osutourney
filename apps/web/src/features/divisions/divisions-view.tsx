"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import Link from "next/link"
import { DataTable } from "@/components/data-table"
import { DivisionFormDialog } from "@/features/competition/division-form-dialog"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { type Row, rowId } from "@/features/divisions/divisions-model"
import type { DivisionsPageModel } from "@/features/divisions/use-divisions-page"

export function DivisionsView({ model }: { model: DivisionsPageModel }) {
  const {
    t,
    feedback,
    edition_id,
    canManage,
    formOpen,
    setFormOpen,
    editing,
    setEditing,
    edition,
    divisions,
    isAssignment,
    canLaunch,
    pendingAppeals,
    divisionRows,
    singleDivision,
    playerCounts,
    teamCounts,
    unassigned,
    poolError,
    editionBase,
    preview,
    auto,
    finalize,
    launch,
    remove,
    openCreate,
    isLoading,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:divisions.title")}
      description={t("dashboard:divisions.description")}
      actions={
        <Toolbar>
          {canLaunch && canManage && singleDivision ? (
            <Button disabled={pendingAppeals > 0} loading={launch.isPending} onClick={() => launch.mutate()}>
              {t("dashboard:edition.opsGuide.ctaByStep.startTournament")}
            </Button>
          ) : null}
          {isAssignment && canManage && !singleDivision ? (
            <>
              <Button variant="outline" loading={preview.isPending} onClick={() => preview.mutate()}>
                {t("dashboard:divisions.preview")}
              </Button>
              <Button variant="outline" loading={auto.isPending} onClick={() => auto.mutate()}>
                {t("dashboard:divisions.autoAssign")}
              </Button>
              <Button disabled={pendingAppeals > 0} loading={finalize.isPending} onClick={() => finalize.mutate()}>
                {t("dashboard:edition.opsGuide.ctaByStep.finalize")}
              </Button>
            </>
          ) : null}
          {isAssignment && canManage && singleDivision ? (
            <>
              <Button variant="outline" loading={auto.isPending} onClick={() => auto.mutate()}>
                {t("dashboard:divisions.autoAssign")}
              </Button>
            </>
          ) : null}
          {canManage ? <Button variant="outline" onClick={openCreate}>{t("dashboard:tournament.createDivision")}</Button> : null}
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <EditionOpsNextBanner
          editionId={edition_id}
          edition={(edition.data ?? null) as Row | null}
          editionBase={editionBase}
          stepIds={["startTournament", "assign", "finalize", "startDivisions"]}
        />
        {isAssignment && pendingAppeals > 0 ? (
          <Text muted>
            {t("dashboard:divisions.pendingAppeals", { count: String(pendingAppeals) })}{" "}
            <Link href={`${editionBase}/screenings`}>{t("dashboard:divisions.reviewAppeals")}</Link>
          </Text>
        ) : null}
        {unassigned > 0 ? (
          <Text muted>{t("dashboard:divisions.unassignedSummary", { count: String(unassigned) })}</Text>
        ) : null}
        {poolError ? <Text muted>{String(poolError)}</Text> : null}
        {isLoading ? <LoadingState /> : null}
        {!isLoading && divisionRows.length === 0 ? (
          <EmptyState title={t("dashboard:divisions.noDivisions")} description={t("dashboard:divisions.noDivisionsHint")}>
            {canManage ? <Button onClick={openCreate}>{t("dashboard:tournament.createDivision")}</Button> : null}
          </EmptyState>
        ) : null}

        {divisionRows.length > 0 ? (
          <DataTable
            loading={divisions.isLoading}
            error={divisions.error ? String(divisions.error) : null}
            rows={divisionRows}
            rowKey={rowId}
            columns={[
              {
                key: "name",
                header: t("dashboard:divisions.name"),
                cell: (row) => <Link href={`${editionBase}/divisions/${rowId(row)}`}>{labelOf(row)}</Link>,
              },
              {
                key: "status",
                header: t("dashboard:common.colStatus"),
                cell: (row) => <StatusChip kind="division" status={String(row.status ?? "pending")} />,
              },
              {
                key: "players",
                header: t("dashboard:divisions.players"),
                cell: (row) => String(playerCounts.get(rowId(row)) ?? 0),
              },
              {
                key: "teams",
                header: t("dashboard:divisions.teams"),
                cell: (row) => String(teamCounts.get(rowId(row)) ?? 0),
              },
              {
                key: "capacity",
                header: t("dashboard:divisions.capacity"),
                cell: (row) => (row.capacity == null ? "—" : String(row.capacity)),
              },
            ]}
            actions={(row) => (
              <Toolbar>
                <Link href={`${editionBase}/divisions/${rowId(row)}`}>
                  <Button size="sm" variant="outline">
                    {t("dashboard:divisions.open")}
                  </Button>
                </Link>
                {canManage ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(row)
                        setFormOpen(true)
                      }}
                    >
                      {t("dashboard:common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        void (async () => {
                          const ok = await feedback.confirm({
                            title: t("dashboard:tournament.deleteDivision"),
                            description: labelOf(row),
                            destructive: true,
                          })
                          if (ok) remove.mutate(row)
                        })()
                      }}
                    >
                      {t("dashboard:common.delete")}
                    </Button>
                  </>
                ) : null}
              </Toolbar>
            )}
          />
        ) : null}
      </Stack>

      <DivisionFormDialog open={formOpen} onOpenChange={setFormOpen} editionId={edition_id} division={editing} />
    </EditionPageChrome>
  )
}
