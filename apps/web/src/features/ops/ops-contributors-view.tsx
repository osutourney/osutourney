"use client"

import { IconPencil, IconTrash } from "@tabler/icons-react"
import {
  Button,
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stack,
  Stat,
  Text,
  Toolbar,
  IconButton,
} from "@osutourney/ui"
import { deleteContributor, patchContributor } from "@/lib/dashboard-api"
import { labelOf } from "@/components/resource-list"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { ListPagination } from "@/components/list-pagination"
import { ContributorFormFields } from "@/features/contributors/contributor-form-fields"
import type { OpsContributorsPageModel } from "@/features/ops/use-ops-contributors-page"

export function OpsContributorsView({ model }: { model: OpsContributorsPageModel }) {
  const {
    t,
    notify,
    feedback,
    qc,
    createForm,
    setCreateForm,
    editId,
    setEditId,
    editForm,
    setEditForm,
    q,
    setQ,
    activeFilter,
    setActiveFilter,
    paging,
    query,
    page,
    rows,
    create,
    saveEdit,
    openEdit,
  } = model

  return (
    <OpsPageChrome
      title={t("dashboard:ops.contributorsTitle")}
      crumb={t("dashboard:ops.contributorsTitle")}
      description={t("dashboard:ops.contributorsDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.navContributors")} value={page.meta.total} size="sm" />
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

      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:ops.createContributor")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="loose">
            <ContributorFormFields form={createForm} onChange={setCreateForm} />
            <Toolbar>
              <Button
                disabled={!createForm.name.trim()}
                loading={create.isPending}
                onClick={() => create.mutate()}
              >
                {t("dashboard:common.create")}
              </Button>
            </Toolbar>
          </Stack>
        </Panel.Body>
      </Panel>

      {editForm && editId ? (
        <Panel variant="elevated">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:ops.editContributor")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <ContributorFormFields form={editForm} onChange={setEditForm} />
              <Toolbar>
                <Button loading={saveEdit.isPending} onClick={() => saveEdit.mutate()}>
                  {t("dashboard:common.save")}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditId(null)
                    setEditForm(null)
                  }}
                >
                  {t("dashboard:common.cancel")}
                </Button>
              </Toolbar>
            </Stack>
          </Panel.Body>
        </Panel>
      ) : null}

      <FilterBar
        onReset={() => {
          setQ("")
          setActiveFilter("all")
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
            value={activeFilter}
            onValueChange={(value) => {
              setActiveFilter(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterStatus")}
            options={[
              { value: "all", label: t("dashboard:ops.filterAll") },
              { value: "active", label: t("dashboard:ops.statusActive") },
              { value: "inactive", label: t("dashboard:ops.statusInactive") },
            ]}
          />
        </FilterField>
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        rows={rows}
        emptyTitle={t("dashboard:ops.noContributors")}
        columns={[
          { key: "name", header: t("dashboard:common.colName"), cell: (row) => labelOf(row) },
          {
            key: "roles",
            header: t("dashboard:contributors.roles"),
            cell: (row) =>
              Array.isArray(row.roles)
                ? (row.roles as string[]).join(", ") || "—"
                : String(row.roles ?? "—"),
          },
          {
            key: "active",
            header: t("dashboard:common.colStatus"),
            cell: (row) => (
              <StatusChip status={row.active === false ? "inactive" : "active"} />
            ),
          },
        ]}
        actions={(row) => (
          <Toolbar>
            <IconButton variant="ghost" onClick={() => openEdit(row)} aria-label={t("dashboard:common.edit")}><IconPencil aria-hidden /></IconButton>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void patchContributor(String(row.id), { active: row.active === false })
                  .then(() => {
                    notify.success(t("dashboard:common.updated"))
                    void qc.invalidateQueries({ queryKey: ["dash-contributors"] })
                  })
                  .catch((e) => notify.error(e))
              }
            >
              {row.active === false ? t("dashboard:ops.activate") : t("dashboard:ops.deactivate")}
            </Button>
            <IconButton
              variant="ghost"
              onClick={() =>
                void (async () => {
                  const ok = await feedback.confirm({
                    title: t("dashboard:ops.deleteContributorTitle"),
                    description: labelOf(row),
                    destructive: true,
                    confirmLabel: t("dashboard:common.delete"),
                  })
                  if (!ok) return
                  try {
                    await deleteContributor(Number(row.id))
                    notify.success(t("dashboard:common.deleted"))
                    if (editId === String(row.id)) {
                      setEditId(null)
                      setEditForm(null)
                    }
                    void qc.invalidateQueries({ queryKey: ["dash-contributors"] })
                  } catch (e) {
                    notify.error(e)
                  }
                })()
              }
             aria-label={t("dashboard:common.delete")}><IconTrash aria-hidden /></IconButton>
          </Toolbar>
        )}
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
