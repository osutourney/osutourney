"use client"

import type { BeatmapListItemView } from '@osutourney/contracts/entity-views';
import type { FmRulesSource } from '@osutourney/contracts/fm-rules-inheritance';
import type { FmRules } from '@osutourney/contracts/mod-score';
import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Segmented,
  slotPrefixOf,
  sortBySlot,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconMessageCircle, IconPencil, IconPlus, IconTerminal2, IconTrash } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { deleteBeatmap, getMapRatings, listMappoolBeatmaps } from "@/features/mappool/api"
import {
  BeatmapCard,
  mpCommandsForBeatmapRows,
  poolStarSpread,
} from "@/features/mappool/beatmap-card"
import { BeatmapFormDialog } from "@/features/mappool/beatmap-form-dialog"
import { MappoolTable } from "@/features/mappool/mappool-table"
import { Reviewers } from "@/features/mappool/reviewers"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"
import { RatingSummary } from "@/features/community/stars"
import { IconAction } from "@/components/icon-action"
import { optionValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const NO_RATING = { average: null, count: 0, reviewers: [] }

const FILTER_KEYS = ["q", "mods", "artist", "mapper"] as const

const modsOf = (row: Row) => slotPrefixOf(String(row.slot ?? ""))
const artistOf = (row: Row) => String(row.artist ?? "")
const mapperOf = (row: Row) => String(row.mapper ?? "")

/**
 * Dashboard beatmap manager for one mappool: filters (mods, artist, mapper),
 * add / edit map in a dialog (with its Free Mod rules tab), copy-all MP, and a
 * BeatmapCard per beatmap. Used on the mappool detail page.
 */
export function MappoolBeatmapsPanel({
  mappoolId,
  title,
  beatmaps: rawBeatmaps,
  loading,
  slotColors,
  gamemode,
  inheritedFmRules,
  canEdit = true,
  canSeeFeedback = false,
  base,
  target,
}: {
  /** Maps the pool is meant to have and the star rating it aims at. */
  target?: { poolSize?: number; starRating?: number }
  mappoolId: string
  title: string
  beatmaps: Row[]
  loading?: boolean
  slotColors?: Record<string, string> | null
  gamemode?: unknown
  /** What a beatmap inherits when it has no Free Mod rules of its own. */
  inheritedFmRules?: { rules: FmRules | undefined; source: FmRulesSource }
  /** Hides add / edit / delete for roles that can only read the pool. */
  canEdit?: boolean
  /** Staff who see the unpublished pool also see what is said about its maps. */
  canSeeFeedback?: boolean
  /** Dashboard URL of the pool. */
  base: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [view, setView] = useState<"cards" | "table">("cards")
  const [formState, setFormState] = useState<
    { mode: "create" } | { mode: "edit"; beatmap: Row } | null
  >(null)

  const ratings = useQuery({
    queryKey: ["map-ratings", mappoolId],
    queryFn: () => getMapRatings(mappoolId),
    enabled: canSeeFeedback,
  })

  const beatmaps = useMemo(
    () => sortBySlot(rawBeatmaps, (row) => String(row.slot ?? "")),
    [rawBeatmaps],
  )
  const pageQuery = useQuery({
    queryKey: ["mappool-beatmaps", mappoolId, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMappoolBeatmaps(
        mappoolId,
        withPageParams(
          {
            q: filters.values.q,
            mods: filters.values.mods,
            artist: filters.values.artist,
            mapper: filters.values.mapper,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList<BeatmapListItemView>(pageQuery.data, paging.limit), [pageQuery.data, paging.limit])
  const visible = useMemo(
    () => sortBySlot(page.items, (row) => String(row.slot ?? "")),
    [page.items],
  )

  // The table is the whole pool at once, so it filters here what the cards ask of the API.
  const tableRows = useMemo(() => {
    const { q, mods, artist, mapper } = filters.values
    const needle = q.trim().toLowerCase()
    return beatmaps.filter((row) =>
      (!mods || String(row.slot ?? "").toUpperCase().startsWith(mods.toUpperCase()))
      && (!artist || artistOf(row) === artist)
      && (!mapper || mapperOf(row) === mapper)
      && (!needle || [row.title, row.artist, row.mapper, row.difficulty, row.slot]
        .some((value) => String(value ?? "").toLowerCase().includes(needle))))
  }, [beatmaps, filters.values])
  const starSpread = poolStarSpread(beatmaps)
  const allMpCommands = mpCommandsForBeatmapRows(beatmaps)
  const nextIndex = beatmaps.reduce((max, row) => Math.max(max, Number(row.index ?? -1)), -1) + 1

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
    void qc.invalidateQueries({ queryKey: ["mappool-beatmaps", mappoolId] })
    void qc.invalidateQueries({ queryKey: ["mappools"] })
  }

  async function remove(bm: Row) {
    const ok = await feedback.confirm({
      title: t("dashboard:mappools.deleteBeatmap"),
      description: String(bm.title ?? bm.slot ?? bm.id),
      destructive: true,
    })
    if (!ok) return
    try {
      if (!await withSlotTakeover(feedback, t, ({ reason }) => deleteBeatmap(String(bm.id), reason))) return
      notify.success(t("dashboard:common.deleted"))
      refresh()
    } catch (e) {
      notify.error(e)
    }
  }

  const rowActions = (bm: Row) => (
    <>
      <IconAction
        label={t("dashboard:mappools.openMap")}
        nativeButton={false}
        render={<Link href={`${base}/maps/${String(bm.osuBeatmapId)}`} />}
      >
        <IconMessageCircle size={16} />
      </IconAction>
      {canEdit ? (
        <>
          <IconAction
            label={t("dashboard:common.edit")}
            onClick={() => setFormState({ mode: "edit", beatmap: bm })}
          >
            <IconPencil size={16} />
          </IconAction>
          <IconAction label={t("dashboard:common.delete")} onClick={() => void remove(bm)}>
            <IconTrash size={16} />
          </IconAction>
        </>
      ) : null}
    </>
  )

  const toOptions = (values: string[]) => values.map((value) => ({ value, label: value }))

  return (
    <Panel>
      <Panel.Header>
        <Stack row wrap>
          <Text style={{ fontWeight: 600 }}>{title}</Text>
          {starSpread ? (
            <Text muted>
              SR {starSpread.min.toFixed(2)} – {starSpread.max.toFixed(2)}
            </Text>
          ) : null}
          {target?.starRating ? (
            <Text muted>{t("dashboard:mappools.targetSr", { sr: target.starRating.toFixed(2) })}</Text>
          ) : null}
          <Text muted>
            {beatmaps.length}{target?.poolSize ? `/${target.poolSize}` : ""} {t("dashboard:mappools.beatmaps")}
          </Text>
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <Toolbar>
            {canEdit ? (
              <Button onClick={() => setFormState({ mode: "create" })}>
                <IconPlus size={16} aria-hidden />
                {t("dashboard:mappools.addBeatmap")}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              disabled={!allMpCommands}
              onClick={() => {
                void navigator.clipboard.writeText(allMpCommands)
                notify.success(t("dashboard:mappools.mpCopied"))
              }}
            >
              <IconTerminal2 size={14} aria-hidden />
              {t("dashboard:mappools.copyAllMp")}
            </Button>
            <Text muted>
              {allMpCommands ? allMpCommands.split("\n").length : 0} {t("dashboard:mappools.mpLines")}
            </Text>
            <Segmented
              aria-label={t("dashboard:mappools.viewMode")}
              value={view}
              onValueChange={setView}
              options={[
                { value: "cards", label: t("dashboard:mappools.viewCards") },
                { value: "table", label: t("dashboard:mappools.viewTable") },
              ]}
            />
          </Toolbar>

          <ListFilters
            search={filters.values.q}
            onSearchChange={(q) => filters.set({ q })}
            searchPlaceholder={t("dashboard:mappools.searchBeatmaps")}
            activeCount={filters.activeCount}
            onClear={filters.clear}
          >
            <FilterSelect
              label={t("dashboard:mappools.filterMods")}
              value={filters.values.mods}
              onChange={(mods) => filters.set({ mods })}
              options={toOptions(
                Array.isArray(page.meta.facets?.mods)
                  ? (page.meta.facets.mods as unknown[]).map(String)
                  : optionValues(beatmaps, modsOf),
              )}
            />
            <FilterSelect
              label={t("dashboard:mappools.fieldArtist")}
              value={filters.values.artist}
              onChange={(artist) => filters.set({ artist })}
              options={toOptions(
                Array.isArray(page.meta.facets?.artists)
                  ? (page.meta.facets.artists as unknown[]).map(String)
                  : optionValues(beatmaps, artistOf),
              )}
            />
            <FilterSelect
              label={t("dashboard:mappools.fieldMapper")}
              value={filters.values.mapper}
              onChange={(mapper) => filters.set({ mapper })}
              options={toOptions(
                Array.isArray(page.meta.facets?.mappers)
                  ? (page.meta.facets.mappers as unknown[]).map(String)
                  : optionValues(beatmaps, mapperOf),
              )}
            />
          </ListFilters>

          {loading || pageQuery.isLoading ? <LoadingState /> : null}
          {!loading && !pageQuery.isLoading && beatmaps.length === 0 ? (
            <EmptyState title={t("dashboard:mappools.emptyBeatmaps")}>
              {canEdit ? (
                <Button onClick={() => setFormState({ mode: "create" })}>
                  {t("dashboard:mappools.addBeatmap")}
                </Button>
              ) : null}
            </EmptyState>
          ) : null}
          {view === "cards" && page.meta.total > 0 ? <ListCount shown={visible.length} total={page.meta.total} /> : null}
          {beatmaps.length > 0 && (view === "table" ? tableRows : visible).length === 0 && !pageQuery.isLoading ? (
            <EmptyState title={t("dashboard:list.emptyFiltered")}>
              <Button variant="outline" onClick={filters.clear}>
                {t("dashboard:list.clearFilters")}
              </Button>
            </EmptyState>
          ) : null}

          {view === "table" ? (
            tableRows.length ? (
              <MappoolTable
                beatmaps={tableRows}
                base={base}
                slotColors={slotColors}
                ratings={canSeeFeedback ? ratings.data ?? {} : undefined}
                actions={rowActions}
              />
            ) : null
          ) : (
            <>
              <div className="beatmap-card-grid">
                {visible.map((bm) => {
                  const rating = ratings.data?.[String(bm.osuBeatmapId)] ?? NO_RATING
                  return (
                    <BeatmapCard
                      key={String(bm.id)}
                      beatmap={bm}
                      variant="portal"
                      slotColors={slotColors}
                      onCopied={(kind) =>
                        notify.success(
                          kind === "mp"
                            ? t("dashboard:mappools.mpCopied")
                            : t("dashboard:mappools.idCopied"),
                        )
                      }
                      footer={
                        <Stack row wrap spacing="tight">
                          <RatingSummary rating={rating} />
                          <Reviewers reviewers={rating.reviewers} />
                        </Stack>
                      }
                      extraActions={rowActions(bm)}
                    />
                  )
                })}
              </div>
              <ListPagination
                page={page.meta.page}
                limit={page.meta.limit}
                total={page.meta.total}
                pages={page.meta.pages}
                shown={visible.length}
                disabled={pageQuery.isFetching}
                onPageChange={paging.setPage}
                onLimitChange={paging.setLimit}
              />
            </>
          )}
        </Stack>
      </Panel.Body>

      <BeatmapFormDialog
        mode={formState?.mode ?? "create"}
        open={formState !== null}
        onOpenChange={(open) => {
          if (!open) setFormState(null)
        }}
        mappoolId={mappoolId}
        beatmap={formState?.mode === "edit" ? formState.beatmap : null}
        nextIndex={nextIndex}
        inheritedFmRules={inheritedFmRules}
        slotColors={slotColors}
        gamemode={gamemode}
        onSaved={refresh}
      />
    </Panel>
  )
}
