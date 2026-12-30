"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FilterBar,
  FilterField,
  Input,
  NumberStepper,
  Toolbar,
} from "@osutourney/ui"
import type { OpsLicenseView } from "@osutourney/contracts/read-views"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { ListPagination } from "@/components/list-pagination"
import { useNotify } from "@/components/notify/toast"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { grantLicenseCredits, listOpsLicenses } from "@/features/ops/api"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"

export default function OpsLicensesPage() {
  const { t } = useSiteI18n()
  const queryClient = useQueryClient()
  const paging = useListPage()
  const notify = useNotify()
  const [q, setQ] = useState("")
  const [granting, setGranting] = useState<OpsLicenseView | null>(null)
  const [editions, setEditions] = useState(1)

  const query = useQuery({
    queryKey: ["ops-licenses", q, paging.page, paging.limit],
    queryFn: () => listOpsLicenses(withPageParams({ q: q.trim() }, paging.page, paging.limit)),
  })
  const page = useMemo(() => asPagedList<OpsLicenseView>(query.data, paging.limit), [query.data, paging.limit])

  const grant = useMutation({
    mutationFn: (tournamentId: number) => grantLicenseCredits({ tournament_id: tournamentId, editions }),
    onSuccess: () => {
      notify.success(t("dashboard:ops.licenses.granted"))
      setGranting(null)
      void queryClient.invalidateQueries({ queryKey: ["ops-licenses"] })
    },
    onError: (error) => notify.error(error),
  })

  return (
    <OpsPageChrome
      title={t("dashboard:ops.licenses.title")}
      crumb={t("dashboard:ops.licenses.title")}
      description={t("dashboard:ops.licenses.description")}
    >
      <FilterBar
        onReset={() => {
          setQ("")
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
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={page.items.map((row) => ({ ...row, id: row.tournament_id }))}
        emptyTitle={t("dashboard:ops.licenses.empty")}
        emptyDescription={t("dashboard:ops.listEmptyDescription")}
        rowKey={(row) => String(row.tournament_id)}
        columns={[
          { key: "name", header: t("dashboard:ops.licenses.colTournament"), cell: (row) => row.name },
          { key: "credits", header: t("dashboard:ops.licenses.colCredits"), cell: (row) => row.credits },
          { key: "licensed", header: t("dashboard:ops.licenses.colLicensed"), cell: (row) => row.licensedEditions },
          { key: "free", header: t("dashboard:ops.licenses.colFree"), cell: (row) => row.freeEditions },
          {
            key: "actions",
            header: "",
            cell: (row) => (
              <Button size="sm" variant="outline" onClick={() => { setEditions(1); setGranting(row) }}>
                {t("dashboard:ops.licenses.grant")}
              </Button>
            ),
          },
        ]}
      />
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={page.items.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />

      <Dialog open={granting !== null} onOpenChange={(open) => { if (!open) setGranting(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:ops.licenses.grant")}</DialogTitle>
            <DialogDescription>{t("dashboard:ops.licenses.grantBody", { name: granting?.name ?? "" })}</DialogDescription>
          </DialogHeader>
          <NumberStepper
            value={editions}
            onChange={(value) => setEditions(Number(value) || 1)}
            min={1}
            max={100}
            aria-label={t("dashboard:ops.licenses.colCredits")}
          />
          <Toolbar>
            <Button variant="outline" onClick={() => setGranting(null)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={grant.isPending} onClick={() => granting && grant.mutate(granting.tournament_id)}>
              {t("dashboard:ops.licenses.grant")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>
    </OpsPageChrome>
  )
}
