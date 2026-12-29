"use client"

import type { RoundView } from '@osutourney/contracts/competition-views';
import { formatBestOfForRound } from '@osutourney/contracts/referee-rules-facts';
import { DIVISION_ROUND_CODE_OPTIONS } from '@osutourney/contracts/round-templates';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import {
  IconAdjustments,
  IconCalendarEvent,
  IconMusic,
  IconPlus,
  IconStar,
  IconTrophy,
} from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { RowMenu, type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { statusText, StatusChip } from "@/components/status-chip"
import { createRound, deleteRound, listRounds } from "@/features/competition/api"
import {
  isLosersRoundCode,
  ROUND_CODE_OPTIONS,
  roundCodeLabel,
  roundFormatForCode,
  roundTypeForCode,
  type RoundCode,
} from "@/features/competition/round-options"
import { getEdition, getStarSummaries, type StarSummary } from "@/features/dashboard/api"
import { hasRoundRuleOverrides } from "@/lib/round-rules"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { poolCoverUrl } from "@/features/mappool/beatmap-card"
import { SlotTallyChips } from "@/features/mappool/slot-counts"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { formatDate } from "@/lib/format-date"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { formatStarRange } from "@/features/dashboard/star-summary"
import { UNASSIGNED, facetValues } from "@/lib/list-filters"
import { toEntityId } from "@/lib/public-id"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "division", "status"] as const

const STAGE_ORDER = new Map<string, number>(
  DIVISION_ROUND_CODE_OPTIONS.map((code, index) => [code, index]),
)

function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

function settingsOf(row: Row): Record<string, unknown> {
  return (row.settings ?? {}) as Record<string, unknown>
}

function statusOf(row: Row): string {
  return String(row.status ?? settingsOf(row).status ?? "pending")
}

function poolForRound(
  row: Row,
  poolsById: Map<string, Row>,
  poolsByRoundId: Map<string, Row>,
): Row | null {
  const settings = settingsOf(row)
  const boundId = settings.mappool_id ?? settings.mappoolId
  if (boundId != null && boundId !== "") {
    const bound = poolsById.get(String(boundId))
    if (bound) return bound
  }
  return poolsByRoundId.get(String(row.id)) ?? null
}

function stageSortKey(row: Row): number {
  const settings = settingsOf(row)
  const code = typeof settings.code === "string" ? settings.code : ""
  const known = STAGE_ORDER.get(code)
  if (known != null) return known
  // Losers rounds come after the main winner-side stages, ordered by lrN index.
  const side = String(settings.side ?? "")
  if (side === "losers" || side === "loser" || isLosersRoundCode(code)) {
    const match = /^lr(\d+)$/i.exec(code)
    const index = match ? Number(match[1]) : 0
    return STAGE_ORDER.size + 1 + (Number.isFinite(index) ? index : 0)
  }
  return STAGE_ORDER.size
}

export default function RoundsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["rounds", "divisions", "mappools"], ["round", "division", "structure", "mappool"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const canManage = useEditionCan(edition_id, ["manageAll"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false
  const [createOpen, setCreateOpen] = useState(false)

  const rounds = useQuery({
    queryKey: ["rounds", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listRounds(
        toEntityId(edition_id),
        withPageParams(
          {
            q: filters.values.q,
            division: filters.values.division,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const mappools = useQuery({
    queryKey: ["mappools", edition_id],
    queryFn: () => listMappools(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const summaries = useQuery({
    queryKey: ["star-summaries", edition_id],
    queryFn: () => getStarSummaries(edition_id),
  })

  const page = useMemo(() => asPagedList<RoundView>(rounds.data, paging.limit), [rounds.data, paging.limit])
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )
  const all = page.items
  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const divisionOrder = useMemo(
    () => new Map(divisionRows.map((row, index) => [String(row.id), index])),
    [divisionRows],
  )
  const divisionName = useMemo(
    () => new Map(divisionRows.map((row) => [String(row.id), labelOf(row)])),
    [divisionRows],
  )
  const poolRows = useMemo(() => (mappools.data ?? []) as Row[], [mappools.data])
  const poolsById = useMemo(
    () => new Map(poolRows.map((pool) => [String(pool.id), pool])),
    [poolRows],
  )
  const poolsByRoundId = useMemo(() => {
    const map = new Map<string, Row>()
    for (const pool of poolRows) {
      const roundId = pool.round_id ?? pool.roundId
      if (roundId != null && !map.has(String(roundId))) {
        map.set(String(roundId), pool)
      }
    }
    return map
  }, [poolRows])

  const summaryByRound = useMemo(
    () => new Map((summaries.data?.rounds ?? []).map((item) => [String(item.round_id), item])),
    [summaries.data],
  )
  const summaryByPool = useMemo(
    () => new Map((summaries.data?.mappools ?? []).map((item) => [String(item.mappool_id), item])),
    [summaries.data],
  )

  const showDivision = multiDivision && divisionRows.length > 1
  const rows = useMemo(() => {
    return [...all].sort((a, b) => {
      if (showDivision) {
        const divA = divisionIdOf(a)
        const divB = divisionIdOf(b)
        const ordA = divA ? (divisionOrder.get(divA) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER
        const ordB = divB ? (divisionOrder.get(divB) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER
        if (ordA !== ordB) return ordA - ordB
      }
      const stageDiff = stageSortKey(a) - stageSortKey(b)
      if (stageDiff !== 0) return stageDiff
      const idxDiff = Number(a.index ?? 0) - Number(b.index ?? 0)
      if (idxDiff !== 0) return idxDiff
      return Number(a.id ?? 0) - Number(b.id ?? 0)
    })
  }, [all, showDivision, divisionOrder])

  const roundHref = (row: Row) =>
    `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/rounds/${row.id}`

  async function remove(row: Row) {
    const ok = await feedback.confirm({
      title: t("dashboard:rowMenu.deleteTitle", { name: labelOf(row) }),
      description: t("dashboard:rowMenu.deleteBody"),
      destructive: true,
    })
    if (!ok) return
    const done = notify.pending(t("dashboard:common.deleting"))
    try {
      await deleteRound(String(row.id))
      done()
      notify.success(t("dashboard:competition.roundDeleted"))
      void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
    } catch (e) {
      done()
      notify.error(e)
    }
  }

  function menuFor(row: Row): RowAction[] {
    return [
      {
        key: "delete",
        label: t("dashboard:rowMenu.delete"),
        destructive: true,
        onSelect: () => void remove(row),
      },
    ]
  }

  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]
  const statusOptions = facetValues(page.meta.facets?.statuses, all, statusOf).map((value) => ({
    value,
    label: statusText(t, "round", value),
  }))

  return (
    <EditionPageChrome
      title={t("dashboard:rounds.title")}
      description={t("dashboard:rounds.description")}
      actions={
        canManage ? (
          <Button onClick={() => setCreateOpen(true)}>
            <IconPlus size={16} />
            {t("dashboard:structure.createRound")}
          </Button>
        ) : undefined
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:rounds.filterPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          {showDivision ? (
            <FilterSelect
              label={t("dashboard:rows.division")}
              value={filters.values.division}
              onChange={(division) => filters.set({ division })}
              options={divisionOptions}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={statusOptions}
          />
        </ListFilters>

        {rounds.isLoading ? <LoadingState /> : null}
        {rounds.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => rounds.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!rounds.isLoading && !rounds.isError && all.length === 0 ? (
          <EmptyState title={t("dashboard:structure.emptyRounds")} description={t("dashboard:rounds.emptyHint")}>
            {canManage ? (
              <Button onClick={() => setCreateOpen(true)}>
                <IconPlus size={16} />
                {t("dashboard:structure.createRound")}
              </Button>
            ) : null}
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

        {rows.length > 0 ? (
          <div className="mappool-card-grid">
            {rows.map((row) => {
              const division = divisionIdOf(row)
              const pool = poolForRound(row, poolsById, poolsByRoundId)
              const cover = pool ? poolCoverUrl(pool) : null
              const summary: StarSummary | undefined =
                summaryByRound.get(String(row.id))
                ?? (pool ? summaryByPool.get(String(pool.id)) : undefined)
              const mapCount = summary?.count ?? (pool?.beatmapCount != null ? Number(pool.beatmapCount) : 0)
              const subParts = [
                showDivision
                  ? (division ? (divisionName.get(division) ?? division) : t("dashboard:rows.unassigned"))
                  : null,
                pool ? labelOf(pool) : roundCodeCaption(settingsOf(row).code),
              ].filter((part): part is string => Boolean(part))
              const starts = formatDate(row.startsAt)
              const ends = formatDate(row.endsAt)
              const boLabel = formatBestOfForRound(settingsOf(row), edition.data?.settings)
              const customRules = hasRoundRuleOverrides(settingsOf(row))

              return (
                <article
                  key={String(row.id)}
                  className="mappool-card mappool-card--interactive round-card"
                >
                  <span
                    className="mappool-card__banner"
                    style={cover ? { backgroundImage: `url(${cover})` } : undefined}
                  />
                  <div className="mappool-card__body">
                    <Stack row between full spacing="tight" className="mappool-card__head">
                      <span className="mappool-card__title">
                        <Link href={roundHref(row)} className="mappool-card__name round-card__link">
                          {labelOf(row)}
                        </Link>
                        {subParts.length > 0 ? (
                          <span className="mappool-card__sub">{subParts.join(" · ")}</span>
                        ) : null}
                      </span>
                      <span className="round-card__actions">
                        <StatusChip kind="round" status={statusOf(row)} />
                        {canManage ? <RowMenu actions={menuFor(row)} /> : null}
                      </span>
                    </Stack>

                    <ul className="round-card__facts">
                      {boLabel !== "—" ? (
                        <li title={t("dashboard:matches.bestOf")}>
                          <IconTrophy size={15} aria-hidden />
                          <span className="sr-only">{t("dashboard:matches.bestOf")}: </span>
                          {boLabel}
                          {customRules ? (
                            <IconAdjustments
                              size={14}
                              className="round-card__custom"
                              aria-label={t("dashboard:rounds.rulesCustomize")}
                            />
                          ) : null}
                        </li>
                      ) : null}
                      <li title={t("dashboard:rounds.beatmaps")}>
                        <IconMusic size={15} aria-hidden />
                        <span className="sr-only">{t("dashboard:rounds.beatmaps")}: </span>
                        {mapCount}
                      </li>
                      <li title={`${t("dashboard:rows.average")} · ${t("dashboard:rows.range")}: ${formatStarRange(summary)}`}>
                        <IconStar size={15} aria-hidden />
                        <span className="sr-only">{t("dashboard:rows.average")}: </span>
                        {summary?.average?.toFixed(2) ?? "—"}
                      </li>
                      {starts !== "—" || ends !== "—" ? (
                        <li title={`${t("dashboard:structure.startsAt")} – ${t("dashboard:structure.endsAt")}`}>
                          <IconCalendarEvent size={15} aria-hidden />
                          {starts} – {ends}
                        </li>
                      ) : null}
                    </ul>

                    {pool && Array.isArray(pool.slotTallies) && pool.slotTallies.length > 0 ? (
                      <span className="mappool-card__slots">
                        <SlotTallyChips
                          tallies={pool.slotTallies as Array<{ prefix: string; count: number }>}
                          slotColors={slotColors}
                        />
                      </span>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>
        ) : null}
        <ListPagination
          page={page.meta.page}
          limit={page.meta.limit}
          total={page.meta.total}
          pages={page.meta.pages}
          shown={rows.length}
          disabled={rounds.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>

      <CreateRoundDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        editionId={edition_id}
        divisions={divisionRows}
        defaultDivisionId={filters.values.division}
        nextIndex={Math.max(page.meta.total, ...all.map((row) => Number(row.index ?? 0) + 1))}
        showDivision={showDivision}
      />
    </EditionPageChrome>
  )
}

function roundCodeCaption(code: unknown): string | undefined {
  if (typeof code !== "string" || !code) return undefined
  if (isLosersRoundCode(code)) return code.toUpperCase()
  try {
    return roundCodeLabel(code as RoundCode)
  } catch {
    return code
  }
}

function CreateRoundDialog({
  open,
  onOpenChange,
  editionId,
  divisions,
  defaultDivisionId,
  nextIndex,
  showDivision,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  divisions: Row[]
  defaultDivisionId: string
  nextIndex: number
  showDivision: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [divisionId, setDivisionId] = useState("")
  const [code, setCode] = useState("")

  const defaultDivision =
    divisions.find((row) => row.isDefault) ?? divisions[0]
  const firstDivision = defaultDivision ? String(defaultDivision.id) : ""
  const knownDefault = divisions.some((row) => String(row.id) === defaultDivisionId)
  const effectiveDivision =
    divisionId ||
    (showDivision && knownDefault ? defaultDivisionId : firstDivision)

  const create = useMutation({
    mutationFn: () => {
      const roundCode = code as RoundCode
      return createRound({
        division_id: effectiveDivision ? toEntityId(effectiveDivision) : undefined,
        index: nextIndex,
        name: roundCodeLabel(roundCode),
        settings: { code: roundCode, type: roundTypeForCode(roundCode), format: roundFormatForCode(roundCode) },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:structure.roundCreated"))
      setCode("")
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:structure.createRound")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          {showDivision ? (
            <FormField
              label={t("dashboard:common.colDivision")}
              description={t("dashboard:structure.divisionSelectHint")}
            >
              <EntitySelect
                value={effectiveDivision || null}
                onValueChange={(next) => setDivisionId(next ?? "")}
                placeholder={t("dashboard:divisions.chooseDivision")}
                options={divisions.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
              />
            </FormField>
          ) : null}
          <FormField
            label={t("dashboard:structure.roundCode")}
            description={t("dashboard:structure.roundCodeHint")}
          >
            <EntitySelect
              value={code || null}
              onValueChange={(next) => setCode(next ?? "")}
              placeholder={t("dashboard:structure.roundCode")}
              options={ROUND_CODE_OPTIONS.map((value) => ({ value, label: roundCodeLabel(value) }))}
            />
          </FormField>
          <Toolbar className="round-dialog__actions">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button
              disabled={!effectiveDivision || !code}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              {t("dashboard:structure.createRound")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
