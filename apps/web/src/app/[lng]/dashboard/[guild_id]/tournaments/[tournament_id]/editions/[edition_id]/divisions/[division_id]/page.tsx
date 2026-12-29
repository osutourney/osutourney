"use client"

import type { TeamListItemView } from '@osutourney/contracts/entity-views';
import type { DivisionPoolEntryView } from '@osutourney/contracts/read-views';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  LoadingState,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { listTeams } from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import {
  assignDivisions,
  completeDivision,
  confirmDivisionWinner,
  getDivisionPool,
  getDivisionRecommendations,
  listEditionDivisions,
  startDivision,
  type DivisionPoolType,
} from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { UNASSIGNED } from "@/lib/list-filters"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "type", "view"] as const
const rowId = (row: Row) => String(row.id ?? "")
const memberKey = (row: Row, type: DivisionPoolType) => `${String(row.type ?? type)}:${rowId(row)}`
const divisionOf = (row: Row) => (row.division_id == null ? UNASSIGNED : String(row.division_id))

/** Statuses a division can be moved to from its current one. */
const NEXT_DIVISION_STATUS: Record<string, readonly string[]> = {
  pending: ["running"],
  running: ["completed"],
  completed: [],
}

/** One division: its lifecycle, the players or teams in it and the unassigned ones that can join. */
export default function DivisionDetailPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const { lng, guild_id, tournament_id, edition_id, division_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    division_id: string
  }>()
  useEditionRealtime(edition_id, ["division-assignment"], ["division", "edition"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const type: DivisionPoolType = filters.values.type === "team" ? "team" : "player"
  const view = filters.values.view === "unassigned" ? "unassigned" : "members"
  const canManage = useEditionCan(edition_id, ["manageAll"])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [assignOpen, setAssignOpen] = useState(false)
  const [winner, setWinner] = useState("")

  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const scope = view === "unassigned" ? UNASSIGNED : division_id
  const pool = useQuery({
    queryKey: ["division-assignment", "pool", edition_id, type, scope, filters.values.q, paging.page, paging.limit],
    queryFn: () =>
      getDivisionPool(edition_id, {
        type,
        unassignedOnly: false,
        ...withPageParams({ q: filters.values.q, scope, division_id }, paging.page, paging.limit),
      }),
  })
  const recommendations = useQuery({
    queryKey: ["division-assignment", "recommendations", edition_id, type],
    queryFn: () => getDivisionRecommendations(edition_id, type),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id, division_id],
    queryFn: () => listTeams({ edition_id, division: division_id }),
  })

  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const division = divisionRows.find((row) => rowId(row) === division_id) ?? null
  const poolPage = useMemo(() => asPagedList<DivisionPoolEntryView>(pool.data, paging.limit), [pool.data, paging.limit])
  const poolRows = poolPage.items
  const divisionName = useMemo(
    () => new Map(divisionRows.map((row) => [rowId(row), labelOf(row)])),
    [divisionRows],
  )
  const recommendedBy = useMemo(() => {
    const map = new Map<string, string>()
    for (const value of recommendations.data ?? []) {
      const rec = value as Row
      const entry = (rec.entry ?? {}) as Row
      if (rec.recommended_division_id == null) continue
      map.set(`${String(entry.type ?? type)}:${String(entry.id ?? "")}`, String(rec.recommended_division_id))
    }
    return map
  }, [recommendations.data, type])

  const memberCount = Number(poolPage.meta.members ?? poolRows.filter((row) => divisionOf(row) === division_id).length)
  const unassignedCount = Number(poolPage.meta.unassigned ?? poolRows.filter((row) => divisionOf(row) === UNASSIGNED).length)
  const tabRows = poolRows

  const refresh = () => void qc.invalidateQueries({ queryKey: ["division-assignment"] })
  const onError = (error: unknown) => notify.error(error)

  const start = useMutation({
    mutationFn: () => startDivision(edition_id, division_id),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.started"))
      refresh()
    },
    onError,
  })
  const complete = useMutation({
    mutationFn: () => completeDivision(edition_id, division_id, winner || undefined),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.completed"))
      refresh()
    },
    onError,
  })
  const confirmWinner = useMutation({
    mutationFn: (chosen: string) => confirmDivisionWinner(edition_id, division_id, chosen),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.winnerConfirmed"))
      refresh()
    },
    onError,
  })

  async function changeStatus(next: string | null) {
    const current = String(division?.status ?? "pending")
    if (!next || next === current) return
    const ok = await feedback.confirm({
      title: t("dashboard:divisions.statusConfirmTitle", { status: t(`dashboard:divisions.status.${next}`) }),
      description: t("dashboard:divisions.statusConfirmBody"),
      confirmLabel: t("dashboard:common.confirm"),
    })
    if (!ok) return
    if (next === "running") start.mutate()
    if (next === "completed") complete.mutate()
  }

  function toggle(key: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }
  const allSelected = tabRows.length > 0 && tabRows.every((row) => selected.has(memberKey(row, type)))
  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(tabRows.map((row) => memberKey(row, type))) : new Set())

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`

  const memberColumns = [
    {
      key: "check",
      header: <Checkbox checked={allSelected} onCheckedChange={(checked) => toggleAll(checked === true)} />,
      cell: (row: Row) => (
        <Checkbox
          checked={selected.has(memberKey(row, type))}
          onCheckedChange={(checked) => toggle(memberKey(row, type), checked === true)}
        />
      ),
    },
    { key: "name", header: t("dashboard:divisions.name"), cell: (row: Row) => String(row.name ?? row.id) },
    { key: "rank", header: t("dashboard:divisions.rank"), cell: (row: Row) => (row.rank == null ? "—" : String(row.rank)) },
    {
      key: "recommended",
      header: t("dashboard:divisions.recommended"),
      cell: (row: Row) => {
        const id = recommendedBy.get(memberKey(row, type))
        if (!id) return "—"
        const label = divisionName.get(id) ?? id
        return id === divisionOf(row) ? label : `${label} · ${t("dashboard:divisions.outsideRecommendation")}`
      },
    },
    {
      key: "status",
      header: t("dashboard:common.colStatus"),
      cell: (row: Row) => <StatusChip kind={type === "team" ? "team" : "player"} status={String(row.status ?? "pending")} />,
    },
  ]

  const status = String(division?.status ?? "pending")
  const confirmed = division?.winnerConfirmedAt != null
  const chosenWinner = winner || String(division?.winnerTeamId ?? "")
  const winnerOptions = asPagedList<TeamListItemView>(teams.data ?? []).items
    .filter((team) => String(team.division_id ?? "") === division_id)
    .map((team) => ({ value: rowId(team), label: labelOf(team) }))
  const busy = start.isPending || complete.isPending || confirmWinner.isPending

  if (divisions.isLoading) return <LoadingState />
  if (!division) {
    return (
      <EditionPageChrome title={t("dashboard:divisions.title")}>
        <EmptyState title={t("dashboard:divisions.notFound")}>
          <Link href={`${editionBase}/divisions`}>
            <Button variant="outline">{t("dashboard:divisions.backToList")}</Button>
          </Link>
        </EmptyState>
      </EditionPageChrome>
    )
  }

  return (
    <EditionPageChrome
      title={labelOf(division)}
      description={t("dashboard:divisions.detailDescription")}
      actions={
        <Toolbar>
          <Link href={`${editionBase}/divisions`}>
            <Button variant="outline">{t("dashboard:divisions.backToList")}</Button>
          </Link>
          <EntitySelect
            size="sm"
            value={type}
            options={[
              { value: "player", label: t("dashboard:divisions.players") },
              { value: "team", label: t("dashboard:divisions.teams") },
            ]}
            onValueChange={(value) => {
              setSelected(new Set())
              filters.set({ type: value === "team" ? "team" : "" })
              paging.setPage(1)
            }}
          />
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        {canManage ? (
          <Panel>
            <Panel.Body>
              <Toolbar>
                <FormField
                  label={t("dashboard:common.colStatus")}
                  description={t("dashboard:divisions.statusHint")}
                  optionsHelp={Object.keys(NEXT_DIVISION_STATUS).map((value) => ({
                    label: t(`dashboard:divisions.status.${value}`),
                    description: t(`dashboard:divisions.statusHelp.${value}`),
                  }))}
                >
                  <EntitySelect
                    size="sm"
                    value={status}
                    disabled={busy}
                    onValueChange={(next) => void changeStatus(next)}
                    options={[status, ...(NEXT_DIVISION_STATUS[status] ?? [])].map((value) => ({
                      value,
                      label: t(`dashboard:divisions.status.${value}`),
                    }))}
                  />
                </FormField>
                {status !== "pending" ? (
                  <FormField
                    label={t("dashboard:divisions.winner")}
                    description={
                      confirmed
                        ? t("dashboard:divisions.winnerConfirmed")
                        : t("dashboard:divisions.winnerHint")
                    }
                  >
                    <EntitySelect
                      size="sm"
                      value={chosenWinner || null}
                      disabled={confirmed}
                      placeholder={t("dashboard:divisions.winnerSelect")}
                      onValueChange={(value) => setWinner(value ?? "")}
                      options={winnerOptions}
                    />
                  </FormField>
                ) : null}
                {status === "completed" && !confirmed ? (
                  <Button disabled={!chosenWinner || busy} onClick={() => confirmWinner.mutate(chosenWinner)}>
                    {t("dashboard:divisions.confirmWinner")}
                  </Button>
                ) : null}
                <Link href={`${editionBase}/eligibility?division=${division_id}`}>
                  <Button variant="outline">{t("dashboard:divisions.editEligibility")}</Button>
                </Link>
              </Toolbar>
            </Panel.Body>
          </Panel>
        ) : null}

        <Tabs
          value={view}
          onValueChange={(value) => {
            setSelected(new Set())
            filters.set({ view: value === "unassigned" ? "unassigned" : "" })
              paging.setPage(1)
          }}
        >
          <TabsList>
            <TabsTrigger value="members">
              {t("dashboard:divisions.tabMembers")} ({memberCount})
            </TabsTrigger>
            <TabsTrigger value="unassigned">
              {t("dashboard:divisions.tabUnassigned")} ({unassignedCount})
            </TabsTrigger>
          </TabsList>

          <TabsContent value={view}>
            <Stack spacing="loose">
              <ListFilters
                search={filters.values.q}
                onSearchChange={(q) => filters.set({ q })}
                searchPlaceholder={t("dashboard:divisions.searchPlaceholder")}
                activeCount={filters.values.q ? 1 : 0}
                onClear={() => filters.set({ q: "" })}
              />
              <Toolbar>
                <Text muted>{t("dashboard:divisions.selected", { count: String(selected.size) })}</Text>
                <Button disabled={selected.size === 0} onClick={() => setAssignOpen(true)}>
                  {view === "unassigned" ? t("dashboard:divisions.addToDivision") : t("dashboard:divisions.assignSelected")}
                </Button>
              </Toolbar>
              <ListCount shown={tabRows.length} total={poolPage.meta.total} />
              <DataTable
                columns={memberColumns}
                rows={tabRows}
                rowKey={(row) => memberKey(row, type)}
                loading={pool.isLoading}
                error={pool.error ? String(pool.error) : null}
                emptyTitle={
                  view === "unassigned" ? t("dashboard:divisions.emptyPool") : t("dashboard:divisions.emptyDivision")
                }
              />
              <ListPagination
                page={poolPage.meta.page}
                limit={poolPage.meta.limit}
                total={poolPage.meta.total}
                pages={poolPage.meta.pages}
                shown={tabRows.length}
                disabled={pool.isFetching}
                onPageChange={paging.setPage}
                onLimitChange={paging.setLimit}
              />
            </Stack>
          </TabsContent>
        </Tabs>
      </Stack>

      <BulkAssignDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        editionId={edition_id}
        type={type}
        keys={[...selected]}
        divisions={divisionRows}
        defaultTarget={view === "unassigned" ? division_id : null}
        onDone={() => {
          setSelected(new Set())
          refresh()
        }}
      />
    </EditionPageChrome>
  )
}

function BulkAssignDialog({
  open,
  onOpenChange,
  editionId,
  type,
  keys,
  divisions,
  defaultTarget,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  type: DivisionPoolType
  keys: string[]
  divisions: Row[]
  defaultTarget: string | null
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [chosen, setChosen] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const target = chosen ?? defaultTarget

  const assign = useMutation({
    mutationFn: () =>
      assignDivisions(
        editionId,
        keys.map((key) => ({
          type,
          id: key.split(":")[1] ?? "",
          division_id: target === UNASSIGNED ? null : target,
          reason: reason.trim(),
        })),
        "manual",
      ),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.assigned"))
      setReason("")
      setChosen(null)
      onDone()
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:divisions.assignSelected")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <Text muted>{t("dashboard:divisions.selected", { count: String(keys.length) })}</Text>
          <FormField
            label={t("dashboard:assignDivision.division")}
            description={t("dashboard:assignDivision.divisionHint")}
          >
            <EntitySelect
              value={target}
              placeholder={t("dashboard:divisions.chooseDivision")}
              onValueChange={setChosen}
              options={[
                { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
                ...divisions.map((row) => ({ value: rowId(row), label: labelOf(row) })),
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:assignDivision.reason")}
            description={t("dashboard:assignDivision.reasonHint")}
          >
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </FormField>
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button
              disabled={!target || !reason.trim() || keys.length === 0}
              loading={assign.isPending}
              onClick={() => assign.mutate()}
            >
              {t("dashboard:assignDivision.save")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
