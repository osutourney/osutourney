"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import { TICKET_CATEGORIES, TICKET_STATUSES, type TicketCategory } from '@osutourney/contracts/tickets';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageHeader,
  Stack,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { DataTable, type DataColumn } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { createTicket, listTickets, type Ticket } from "@/features/tickets/api"
import { useUrlFilters } from "@/lib/use-url-filters"
import { formatDateTime } from "@/lib/format-date"

const FILTER_KEYS = ["q", "status"] as const

export default function GuildTicketsPage() {
  const { lng, tournament_id } = useParams<{ lng: string; tournament_id: string }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [open, setOpen] = useState(false)
  const [subject, setSubject] = useState("")
  const [category, setCategory] = useState<TicketCategory>("other")
  const [body, setBody] = useState("")

  const tickets = useQuery({
    enabled: Boolean(guild_id),
    queryKey: ["guild-tickets", guild_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listTickets(
        guild_id,
        filters.values.status === "open" || filters.values.status === "closed"
          ? filters.values.status
          : undefined,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
  })

  const create = useMutation({
    mutationFn: () => createTicket(guild_id, { subject, category, body }),
    onSuccess: () => {
      notify.success(t("dashboard:tickets.created"))
      setSubject("")
      setCategory("other")
      setBody("")
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ["guild-tickets", guild_id] })
    },
    onError: (e) => notify.error(e),
  })

  const page = useMemo(() => asPagedList<Ticket>(tickets.data, paging.limit), [tickets.data, paging.limit])
  const all = page.items
  const rows = all

  const columns: DataColumn<Ticket>[] = [
    {
      key: "subject",
      header: t("dashboard:tickets.subject"),
      cell: (row) => (
        <Link href={`/${lng}/dashboard/${tournament_id}/tickets/${row.id}`}>{row.subject}</Link>
      ),
    },
    {
      key: "category",
      header: t("dashboard:tickets.category"),
      cell: (row) => t(`dashboard:tickets.categories.${row.category}`),
    },
    {
      key: "status",
      header: t("dashboard:tickets.status"),
      cell: (row) => (
        <StatusChip
          kind="generic"
          status={row.status}
          label={t(`dashboard:tickets.statuses.${row.status}`)}
        />
      ),
    },
    {
      key: "updated",
      header: t("dashboard:tickets.updated"),
      cell: (row) => formatDateTime(row.updatedAt, { locale: lng }),
    },
  ]

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader
        title={t("dashboard:tickets.title")}
        description={t("dashboard:tickets.description")}
        actions={<Button onClick={() => setOpen(true)}>{t("dashboard:tickets.new")}</Button>}
      />

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      >
        <FilterSelect
          label={t("dashboard:tickets.status")}
          value={filters.values.status}
          onChange={(status) => filters.set({ status })}
          options={TICKET_STATUSES.map((value) => ({
            value,
            label: t(`dashboard:tickets.statuses.${value}`),
          }))}
        />
      </ListFilters>

      {!tickets.isLoading && !tickets.isError && page.meta.total === 0 && !filters.values.q && !filters.values.status ? (
        <EmptyState
          title={t("dashboard:tickets.empty")}
          description={t("dashboard:tickets.emptyHint")}
        >
          <Button onClick={() => setOpen(true)}>{t("dashboard:tickets.new")}</Button>
        </EmptyState>
      ) : (
        <>
          {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
          <DataTable
            columns={columns}
            rows={rows}
            loading={tickets.isLoading}
            error={tickets.isError ? t("dashboard:list.loadFailed") : null}
            emptyTitle={t("dashboard:list.emptyFiltered")}
          />
          <ListPagination
            page={page.meta.page}
            limit={page.meta.limit}
            total={page.meta.total}
            pages={page.meta.pages}
            shown={rows.length}
            disabled={tickets.isFetching}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:tickets.new")}</DialogTitle>
            <DialogDescription>{t("dashboard:tickets.description")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:tickets.subject")}
              description={t("dashboard:tickets.subjectHint")}
            >
              <Input
                value={subject}
                maxLength={160}
                onChange={(e) => setSubject(e.target.value)}
                autoFocus
              />
            </FormField>
            <FormField
              label={t("dashboard:tickets.category")}
              description={t("dashboard:tickets.categoryHint")}
              optionsHelp={TICKET_CATEGORIES.map((value) => ({
                label: t(`dashboard:tickets.categories.${value}`),
                description: t(`dashboard:tickets.categoryHelp.${value}`),
              }))}
            >
              <EntitySelect
                value={category}
                onValueChange={(next) => setCategory((next as TicketCategory | null) ?? "other")}
                options={TICKET_CATEGORIES.map((value) => ({
                  value,
                  label: t(`dashboard:tickets.categories.${value}`),
                }))}
              />
            </FormField>
            <FormField
              label={t("dashboard:tickets.message")}
              description={t("dashboard:tickets.messageHint")}
            >
              <Textarea
                value={body}
                rows={5}
                maxLength={4000}
                onChange={(e) => setBody(e.target.value)}
              />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={subject.trim().length < 3 || !body.trim()}
                loading={create.isPending}
                onClick={() => create.mutate()}
              >
                {t("dashboard:tickets.send")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
