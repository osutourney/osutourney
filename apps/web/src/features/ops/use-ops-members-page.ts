"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { createOpsMember, deleteOpsMember, listOpsMembers } from "@/features/ops/api"

const ACTIVE_PARAM = new Map<string | null, string>([
  ["active", "yes"],
  ["inactive", "no"],
])

export function useOpsMembersPage() {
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
            active: ACTIVE_PARAM.get(activeFilter) ?? "",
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

  return {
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
  }
}

export type OpsMembersPageModel = ReturnType<typeof useOpsMembersPage>
