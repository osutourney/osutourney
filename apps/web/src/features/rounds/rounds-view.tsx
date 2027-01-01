"use client"

import { formatBestOfForRound } from "@osutourney/rules/referee-rules-facts"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  EntityCard,
} from "@osutourney/ui"
import { IconAdjustments, IconCalendarEvent, IconMusic, IconPlus, IconStar, IconTrophy, IconSwords, IconArrowsHorizontal } from "@tabler/icons-react"
import Link from "next/link"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { RowMenu } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { type StarSummary } from "@/lib/dashboard-api"
import { hasRoundRuleOverrides } from "@/lib/round-rules"
import { poolCoverUrl } from "@/features/mappool/beatmap-card"
import { SlotTallyChips } from "@/features/mappool/slot-counts"
import { formatDate } from "@/lib/format-date"
import { formatStarRange } from "@/lib/star-summary"
import { divisionIdOf, poolForRound, roundCodeCaption, settingsOf, statusOf } from "@/features/rounds/rounds-model"
import { CreateRoundDialog } from "@/features/rounds/create-round-dialog"
import type { RoundsPageModel } from "@/features/rounds/use-rounds-page"

export function RoundsView({ model }: { model: RoundsPageModel }) {
  const {
    t,
    edition_id,
    filters,
    paging,
    canManage,
    createOpen,
    setCreateOpen,
    rounds,
    edition,
    page,
    slotColors,
    all,
    divisionRows,
    divisionName,
    poolsById,
    poolsByRoundId,
    summaryByRound,
    summaryByPool,
    showDivision,
    rows,
    roundHref,
    menuFor,
    divisionOptions,
    statusOptions,
  } = model

  const divisionKicker = (division: ReturnType<typeof divisionIdOf>) => {
    if (!division) return t("dashboard:rows.unassigned")
    return divisionName.get(division) ?? division
  }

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
          <div className="entity-card-grid">
            {rows.map((row) => {
              const division = divisionIdOf(row)
              const pool = poolForRound(row, poolsById, poolsByRoundId)
              const cover = pool ? poolCoverUrl(pool) : null
              const summary: StarSummary | undefined =
                summaryByRound.get(String(row.id))
                ?? (pool ? summaryByPool.get(String(pool.id)) : undefined)
              const mapCount = summary?.count ?? (pool?.beatmapCount != null ? Number(pool.beatmapCount) : 0)
              const starts = formatDate(row.startsAt)
              const ends = formatDate(row.endsAt)
              const boLabel = formatBestOfForRound(settingsOf(row), edition.data?.settings)
              const customRules = hasRoundRuleOverrides(settingsOf(row))

              return (
                <EntityCard
                  key={String(row.id)}
                  accent="amber"
                  className="round-card"
                  cover={cover || null}
                  media={<IconSwords aria-hidden />}
                  kicker={showDivision ? divisionKicker(division) : roundCodeCaption(settingsOf(row).code)}
                  title={
                    <Link href={roundHref(row)} className="round-card__link">
                      {labelOf(row)}
                    </Link>
                  }
                  subtitle={pool ? labelOf(pool) : null}
                  status={
                    <>
                      <StatusChip kind="round" status={statusOf(row)} />
                      {canManage ? <span className="round-card__actions"><RowMenu actions={menuFor(row)} /></span> : null}
                    </>
                  }
                  stats={[
                    ...(boLabel !== "—"
                      ? [{
                          label: t("dashboard:matches.bestOf"),
                          icon: <IconTrophy aria-hidden />,
                          value: (
                            <>
                              {boLabel}
                              {customRules ? (
                                <IconAdjustments size={14} className="round-card__custom" aria-label={t("dashboard:rounds.rulesCustomize")} />
                              ) : null}
                            </>
                          ),
                        }]
                      : []),
                    { label: t("dashboard:rounds.beatmaps"), icon: <IconMusic aria-hidden />, accent: "violet", value: mapCount },
                    { label: t("dashboard:rows.average"), icon: <IconStar aria-hidden />, accent: "rose", value: summary?.average?.toFixed(2) ?? "—" },
                    { label: t("dashboard:rows.range"), icon: <IconArrowsHorizontal aria-hidden />, accent: "sky", value: formatStarRange(summary) },
                    ...(starts !== "—" || ends !== "—"
                      ? [{
                          label: `${t("dashboard:structure.startsAt")} – ${t("dashboard:structure.endsAt")}`,
                          icon: <IconCalendarEvent aria-hidden />,
                          accent: "teal" as const,
                          wide: true,
                          value: `${starts} – ${ends}`,
                        }]
                      : []),
                  ]}
                  chips={
                    pool && Array.isArray(pool.slotTallies) && pool.slotTallies.length > 0 ? (
                      <SlotTallyChips
                        tallies={pool.slotTallies as Array<{ prefix: string; count: number }>}
                        slotColors={slotColors}
                      />
                    ) : null
                  }
                />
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
