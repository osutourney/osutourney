"use client"

import {
  Button,
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stat,
  Toolbar,
} from "@osutourney/ui"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { ListPagination } from "@/components/list-pagination"
import { patchOpsMember } from "@/features/ops/api"
import type { OpsMembersPageModel } from "@/features/ops/use-ops-members-page"

export function OpsMembersView({ model }: { model: OpsMembersPageModel }) {
  const {
    t,
    notify,
    qc,
    userId,
    setUserId,
    userLabel,
    setUserLabel,
    role,
    setRole,
    q,
    setQ,
    roleFilter,
    setRoleFilter,
    activeFilter,
    setActiveFilter,
    paging,
    roleOptions,
    query,
    page,
    roleFilters,
    rows,
    create,
    remove,
  } = model

  return (
    <OpsPageChrome
      title={t("dashboard:ops.membersTitle")}
      crumb={t("dashboard:ops.membersTitle")}
      description={t("dashboard:ops.membersDescription")}
      actions={
        <Toolbar>
          <CatalogSearch
            resource="users"
            placeholder={t("dashboard:ops.userPlaceholder")}
            valueLabel={userLabel}
            onSelect={(item) => {
              setUserId(item.id)
              setUserLabel(String(item.label ?? item.name ?? item.id))
            }}
          />
          <FormField
            label={t("dashboard:common.colRole")}
            optionsHelp={roleOptions.map((option) => ({
              label: option.label,
              description: t(`dashboard:ops.roleHelp.${option.value}`),
            }))}
          >
            <EntitySelect
              value={role}
              onValueChange={(next) => setRole(next ?? "support")}
              options={roleOptions}
            />
          </FormField>
          <Button disabled={!userId} loading={create.isPending} onClick={() => create.mutate()}>
            {t("dashboard:ops.addMember")}
          </Button>
        </Toolbar>
      }
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.members")} value={page.meta.total} size="sm" />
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
          setRoleFilter("all")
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
            value={roleFilter}
            onValueChange={(value) => {
              setRoleFilter(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterRole")}
            options={roleFilters}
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
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.noMembers")}
        columns={[
          {
            key: "name",
            header: t("dashboard:common.colMember"),
            cell: (row) => labelOf(row, String(row.user_id ?? "—")),
          },
          {
            key: "user",
            header: t("dashboard:ops.colUserId"),
            cell: (row) => String(row.user_id ?? "—"),
          },
          {
            key: "role",
            header: t("dashboard:common.colRole"),
            cell: (row) =>
              roleOptions.find((option) => option.value === row.role)?.label ?? String(row.role ?? "—"),
          },
          {
            key: "active",
            header: t("dashboard:common.colStatus"),
            cell: (row) => (
              <StatusChip
                kind="staff"
                status={row.active === false ? "inactive" : "active"}
              />
            ),
          },
        ]}
        actions={(row) => (
          <Toolbar>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void patchOpsMember(String(row.id), { active: row.active === false })
                  .then(() => {
                    notify.success(t("dashboard:common.updated"))
                    void qc.invalidateQueries({ queryKey: ["ops-members"] })
                  })
                  .catch((e) => notify.error(e))
              }
            >
              {t("dashboard:ops.toggle")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void remove(row)}
            >
              {t("dashboard:common.delete")}
            </Button>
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
