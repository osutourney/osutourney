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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import {
  createOpsMember,
  deleteOpsMember,
  listOpsMembers,
  patchOpsMember,
} from "@/features/ops/api"

export default function OpsMembersPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [userId, setUserId] = useState("")
  const [userLabel, setUserLabel] = useState("")
  const [role, setRole] = useState("support")
  const [q, setQ] = useState("")
  const [roleFilter, setRoleFilter] = useState<string | null>("all")
  const [activeFilter, setActiveFilter] = useState<string | null>("all")
  const paging = useListPage()

  const roleOptions = useMemo(
    () => [
      { value: "support", label: t("dashboard:ops.roleSupport") },
      { value: "operations", label: t("dashboard:ops.roleOperations") },
      { value: "billing", label: t("dashboard:ops.roleBilling") },
      { value: "owner", label: t("dashboard:ops.roleOwner") },
    ],
    [t],
  )

  const query = useQuery({
    queryKey: ["ops-members", paging.page, paging.limit, q, roleFilter, activeFilter],
    queryFn: () =>
      listOpsMembers(
        withPageParams(
          {
            q,
            role: roleFilter && roleFilter !== "all" ? roleFilter : "",
            active: activeFilter === "active" ? "yes" : activeFilter === "inactive" ? "no" : "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const roleFilters = useMemo(() => {
    const facets = page.meta.facets
    const values = Array.isArray(facets?.roles) ? facets.roles.map(String) : []
    return [
      { value: "all", label: t("dashboard:ops.filterAll") },
      ...roleOptions.filter((option) => values.includes(option.value)),
    ]
  }, [page.meta.facets, roleOptions, t])
  const rows = allRows

  const create = useMutation({
    mutationFn: () => createOpsMember({ user_id: userId, role }),
    onSuccess: () => {
      notify.success(t("dashboard:ops.memberAdded"))
      setUserId("")
      setUserLabel("")
      void qc.invalidateQueries({ queryKey: ["ops-members"] })
    },
    onError: (e) => notify.error(e),
  })

  async function remove(row: Record<string, unknown>) {
    const ok = await feedback.confirm({
      title: t("dashboard:ops.deleteMemberTitle"),
      description: labelOf(row, String(row.user_id ?? "")),
      destructive: true,
      confirmLabel: t("dashboard:common.delete"),
    })
    if (!ok) return
    try {
      await deleteOpsMember(Number(row.id))
      notify.success(t("dashboard:common.deleted"))
      void qc.invalidateQueries({ queryKey: ["ops-members"] })
    } catch (error) {
      notify.error(error)
    }
  }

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
