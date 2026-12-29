"use client"

import { toEntityId } from "@/lib/public-id"
import type { StaffListItemView } from '@osutourney/contracts/entity-views';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
} from "@/components/entity"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { StaffMemberCard } from "@/components/staff-member-card"
import { StaffRoleChecklist } from "@/features/dashboard/staff-role-checklist"
import { useAuth } from "@/features/auth/auth-provider"
import {
  approveStaffMember,
  createStaffMember,
  listStaff,
  patchStaffStatus,
  rejectStaffMember,
  updateStaffMember,
} from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel, normalizeOpsRows } from "@/features/ops/ops-rows"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "role", "status"] as const

function rolesOf(row: Row): string[] {
  if (Array.isArray(row.roles)) return [...new Set(row.roles.map(String))]
  return row.roles ? [String(row.roles)] : []
}

function isManageAllRoles(roles: string[]) {
  return roles.includes("host") || roles.includes("co_host")
}

function isHostRoles(roles: string[]) {
  return roles.includes("host")
}

export default function StaffPage() {
  const { t } = useSiteI18n()
  const { user } = useAuth()
  const meId = user?.id != null ? String(user.id) : ""
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const staffBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/staff`
  const notify = useNotify()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["staff", "staff-page"], ["staff"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const [userId, setUserId] = useState("")
  const [userLabel, setUserLabel] = useState("")
  const [createRoles, setCreateRoles] = useState<string[]>(["referee"])
  const [createOpen, setCreateOpen] = useState(false)
  const [editRow, setEditRow] = useState<Row | null>(null)
  const [editRoles, setEditRoles] = useState<string[]>([])
  const [editActive, setEditActive] = useState(true)

  const rolesQuery = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
  })
  const query = useQuery({
    queryKey: ["staff-page", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listStaff(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            role: filters.values.role,
            status: filters.values.status === "pending" ? "inactive" : filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["staff", edition_id] })
    void qc.invalidateQueries({ queryKey: ["staff-page", edition_id] })
  }

  const page = useMemo(() => asPagedList<StaffListItemView>(query.data, paging.limit), [query.data, paging.limit])
  const all = useMemo(() => normalizeOpsRows(rolesQuery.data), [rolesQuery.data])
  const myRoles = useMemo(() => {
    const mine = all.find((row) => String(row.user_id) === meId)
    return mine ? rolesOf(mine) : []
  }, [all, meId])
  const iAmHost = isHostRoles(myRoles)

  function canMutateRow(row: Row): boolean {
    if (!meId) return false
    if (String(row.user_id) === meId) return false
    if (isManageAllRoles(rolesOf(row)) && !iAmHost) return false
    return true
  }

  const create = useMutation({
    mutationFn: () =>
      createStaffMember({
        edition_id: toEntityId(edition_id),
        user_id: toEntityId(userId),
        roles: createRoles.length ? createRoles : ["referee"],
        permissions: [],
        active: true,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:staff.staffAdded"))
      setUserId("")
      setUserLabel("")
      setCreateRoles(["referee"])
      setCreateOpen(false)
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const saveEdit = useMutation({
    mutationFn: () =>
      updateStaffMember(String(editRow?.id), {
        roles: editRoles.length ? editRoles : ["referee"],
        active: editActive,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      setEditRow(null)
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const toggleActive = useMutation({
    mutationFn: (row: Row) => patchStaffStatus(String(row.id), row.active === false),
    onSuccess: () => {
      notify.success(t("dashboard:common.statusUpdated"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const approve = useMutation({
    mutationFn: (row: Row) => approveStaffMember(String(row.id)),
    onSuccess: () => {
      notify.success(t("dashboard:staff.approved"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const reject = useMutation({
    mutationFn: (row: Row) => rejectStaffMember(String(row.id)),
    onSuccess: () => {
      notify.success(t("dashboard:staff.rejected"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const roleOptions = useMemo(
    () =>
      [...new Set(all.flatMap(rolesOf))].sort().map((value) => ({
        value,
        label: humanizeOptionLabel(value),
      })),
    [all],
  )

  const rows = page.items

  const pendingCount = all.filter((row) => row.active === false).length

  function openEdit(row: Row) {
    if (!canMutateRow(row)) return
    const roles = rolesOf(row)
    setEditRow(row)
    setEditRoles(roles.length ? roles : ["referee"])
    setEditActive(row.active !== false)
  }

  function menuFor(row: Row): RowAction[] {
    const pending = row.active === false
    const mutable = canMutateRow(row)
    // The card already has "Open", except on pending requests (Approve / Reject take its place).
    const actions: RowAction[] = pending
      ? [{ key: "open", label: t("dashboard:common.open"), href: `${staffBase}/${row.id}` }]
      : []
    if (mutable && !pending) {
      actions.push({
        key: "toggle",
        label: t("dashboard:rowMenu.deactivate"),
        separated: true,
        onSelect: () => toggleActive.mutate(row),
      })
    }
    if (mutable && pending) {
      actions.push({ key: "edit", label: t("dashboard:rowMenu.edit"), onSelect: () => openEdit(row) })
    }
    return actions
  }

  return (
    <EditionPageChrome
      title={t("dashboard:staff.title")}
      description={t("dashboard:staff.description")}
      actions={<Button onClick={() => setCreateOpen(true)}>{t("dashboard:staff.addStaff")}</Button>}
    >
      <Stack spacing="loose">
        {pendingCount > 0 ? (
          <Text muted>{t("dashboard:staff.pendingCount", { count: pendingCount })}</Text>
        ) : null}
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:staff.searchPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:rows.role")}
            value={filters.values.role}
            onChange={(role) => filters.set({ role })}
            options={roleOptions}
          />
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={[
              { value: "active", label: t("dashboard:ops.statusActive") },
              { value: "pending", label: t("dashboard:staff.statusPending") },
              { value: "inactive", label: t("dashboard:ops.statusInactive") },
            ]}
          />
        </ListFilters>

        {query.isLoading ? <LoadingState /> : null}
        {query.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => query.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!query.isLoading && !query.isError && all.length === 0 ? (
          <EmptyState title={t("dashboard:staff.empty")}>
            <Button onClick={() => setCreateOpen(true)}>{t("dashboard:staff.addStaff")}</Button>
          </EmptyState>
        ) : null}
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
        {all.length > 0 && rows.length === 0 ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : null}

        <div className="staff-member-grid">
          {rows.map((row) => {
            const pending = row.active === false
            const mutable = canMutateRow(row)
            const busy =
              (approve.isPending && approve.variables === row) ||
              (reject.isPending && reject.variables === row)
            return (
              <StaffMemberCard
                key={String(row.id)}
                name={rowUserDisplayName(row)}
                avatarUrl={rowUserAvatar(row)}
                country={rowUserCountry(row)}
                rolesLabel={rolesOf(row).map(humanizeOptionLabel).join(", ")}
                pending={pending}
                openHref={`${staffBase}/${row.id}`}
                busy={busy}
                canMutate={mutable}
                onApprove={() => approve.mutate(row)}
                onReject={() => reject.mutate(row)}
                onEdit={() => openEdit(row)}
                menuActions={menuFor(row)}
              />
            )
          })}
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
      </Stack>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:staff.addStaff")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <CatalogSearch
              resource="users"
              placeholder={t("dashboard:staff.userToAdd")}
              valueLabel={userLabel}
              onSelect={(item) => {
                setUserId(String(item.id))
                setUserLabel(String(item.label ?? item.username ?? item.name ?? item.id))
              }}
            />
            <Text style={{ fontWeight: 600 }}>{t("dashboard:common.colRole")}</Text>
            <StaffRoleChecklist value={createRoles} onChange={setCreateRoles} />
            <Toolbar>
              <Button disabled={!userId} loading={create.isPending} onClick={() => create.mutate()}>
                {t("dashboard:staff.addStaff")}
              </Button>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={editRow !== null} onOpenChange={(open) => !open && setEditRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("dashboard:common.edit")} · {editRow ? rowUserDisplayName(editRow) : ""}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
              <Checkbox
                checked={editActive}
                onCheckedChange={(checked) => setEditActive(checked === true)}
              />
              <Text>{t("dashboard:ops.statusActive")}</Text>
            </label>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:common.colRole")}</Text>
            <StaffRoleChecklist value={editRoles} onChange={setEditRoles} />
            <Toolbar>
              <Button disabled={!editRoles.length} loading={saveEdit.isPending} onClick={() => saveEdit.mutate()}>
                {t("dashboard:common.save")}
              </Button>
              <Button variant="outline" onClick={() => setEditRow(null)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </EditionPageChrome>
  )
}
