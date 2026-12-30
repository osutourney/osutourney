"use client"

import { formatBestOfForRound } from "@osutourney/contracts/referee-rules-facts"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
} from "@osutourney/ui"
import {
  IconAdjustments,
  IconCalendarEvent,
  IconMusic,
  IconPlus,
  IconStar,
  IconTrophy,
} from "@tabler/icons-react"
import Link from "next/link"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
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
import { formatStarRange } from "@/features/dashboard/star-summary"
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
