"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { createContributor, listContributors, patchContributor } from "@/lib/dashboard-api"
import { useNotify } from "@/components/notify/toast"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import {
  contributorFormFromRow,
  contributorPayloadFromForm,
  emptyContributorForm,
  type ContributorFormValues,
} from "@/features/contributors/contributor-form-fields"

const ACTIVE_PARAM = new Map<string | null, string>([
  ["active", "yes"],
  ["inactive", "no"],
])

export function useOpsContributorsPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [createForm, setCreateForm] = useState<ContributorFormValues>(emptyContributorForm)
  const [editId, setEditId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<ContributorFormValues | null>(null)
  const [q, setQ] = useState("")
  const [activeFilter, setActiveFilter] = useState<string | null>("all")
  const paging = useListPage()

  const query = useQuery({
    queryKey: ["dash-contributors", paging.page, paging.limit, q, activeFilter],
    queryFn: () =>
      listContributors(
        withPageParams(
          {
            q,
            active: ACTIVE_PARAM.get(activeFilter) ?? "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const rows = page.items

  const create = useMutation({
    mutationFn: () => createContributor(contributorPayloadFromForm(createForm)),
    onSuccess: () => {
      notify.success(t("dashboard:ops.contributorCreated"))
      setCreateForm(emptyContributorForm())
      void qc.invalidateQueries({ queryKey: ["dash-contributors"] })
    },
    onError: (e) => notify.error(e),
  })

  const saveEdit = useMutation({
    mutationFn: () => {
      if (!editId || !editForm) throw new Error(t("dashboard:ops.noContributorSelected"))
      return patchContributor(editId, contributorPayloadFromForm(editForm))
    },
    onSuccess: () => {
      notify.success(t("dashboard:ops.contributorUpdated"))
      setEditId(null)
      setEditForm(null)
      void qc.invalidateQueries({ queryKey: ["dash-contributors"] })
    },
    onError: (e) => notify.error(e),
  })

  function openEdit(row: Record<string, unknown>) {
    setEditId(String(row.id))
    setEditForm(contributorFormFromRow(row))
  }

  return {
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
  }
}

export type OpsContributorsPageModel = ReturnType<typeof useOpsContributorsPage>
