"use client"

import { toEntityId } from "@/lib/public-id"
import type { StaffListItemView } from "@osutourney/contracts/entity-views"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import {
  approveStaffMember,
  createStaffMember,
  listStaff,
  patchStaffStatus,
  rejectStaffMember,
  updateStaffMember,
} from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel, normalizeOpsRows } from "@/features/ops/ops-rows"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, type Row, rolesOf, isHostRoles, isManageAllRoles } from "@/features/staff/staff-model"

export function useStaffPage() {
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

  return {
    t,
    staffBase,
    filters,
    paging,
    userId,
    setUserId,
    userLabel,
    setUserLabel,
    createRoles,
    setCreateRoles,
    createOpen,
    setCreateOpen,
    editRow,
    setEditRow,
    editRoles,
    setEditRoles,
    editActive,
    setEditActive,
    query,
    page,
    all,
    canMutateRow,
    create,
    saveEdit,
    approve,
    reject,
    roleOptions,
    rows,
    pendingCount,
    openEdit,
    menuFor,
  }
}

export type StaffPageModel = ReturnType<typeof useStaffPage>
