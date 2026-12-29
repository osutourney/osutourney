"use client"

import type { BeatmapListItemView } from "@osutourney/contracts"
import type { FmRules, FmRulesSource } from "@osutourney/contracts"
import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  slotPrefixOf,
  sortBySlot,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { deleteBeatmap, listMappoolBeatmaps } from "@/features/mappool/api"
import {
  BeatmapCard,
  mpCommandsForBeatmapRows,
  poolStarSpread,
} from "@/features/mappool/beatmap-card"
import { BeatmapFormDialog } from "@/features/mappool/beatmap-form-dialog"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"
import { ReplaysDialog, type ReplayTarget } from "@/features/mappool/replays-dialog"
import { ThreadDialog } from "@/features/community/thread-dialog"
import { optionValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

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
  canUploadReplays = false,
  canManageReplays = false,
}: {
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
  canUploadReplays?: boolean
  canManageReplays?: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [formState, setFormState] = useState<
    { mode: "create" } | { mode: "edit"; beatmap: Row } | null
  >(null)

  const [discussing, setDiscussing] = useState<Row | null>(null)
  const [replaysOf, setReplaysOf] = useState<ReplayTarget | null>(null)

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
          <Text muted>
            {beatmaps.length} {t("dashboard:mappools.beatmaps")}
          </Text>
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <Toolbar>
            {canEdit ? (
              <Button onClick={() => setFormState({ mode: "create" })}>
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
              {t("dashboard:mappools.copyAllMp")}
            </Button>
            <Text muted>
              {allMpCommands ? allMpCommands.split("\n").length : 0} {t("dashboard:mappools.mpLines")}
            </Text>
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
          {page.meta.total > 0 ? <ListCount shown={visible.length} total={page.meta.total} /> : null}
          {beatmaps.length > 0 && visible.length === 0 && !pageQuery.isLoading ? (
            <EmptyState title={t("dashboard:list.emptyFiltered")}>
              <Button variant="outline" onClick={filters.clear}>
                {t("dashboard:list.clearFilters")}
              </Button>
            </EmptyState>
          ) : null}

          <div className="beatmap-card-grid">
            {visible.map((bm) => (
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
                extraActions={
                  <>
                    <Button size="sm" variant="outline" onClick={() => setDiscussing(bm)}>
                      {t("common:community.discuss")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setReplaysOf({
                        osuBeatmapId: Number(bm.osuBeatmapId),
                        title: `${String(bm.slot)} · ${String(bm.title ?? bm.osuBeatmapId)}`,
                      })}
                    >
                      {t("dashboard:mappools.replays")}
                    </Button>
                    {canEdit ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setFormState({ mode: "edit", beatmap: bm })}
                      >
                        {t("dashboard:common.edit")}
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => remove(bm)}>
                        {t("dashboard:common.delete")}
                      </Button>
                    </>
                    ) : null}
                  </>
                }
              />
            ))}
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
        </Stack>
      </Panel.Body>

      <ThreadDialog
        subject={discussing ? { type: "pool_map", key: `${mappoolId}:${String(discussing.osuBeatmapId)}` } : null}
        title={discussing ? `${String(discussing.slot)} · ${String(discussing.title ?? discussing.osuBeatmapId)}` : ""}
        onClose={() => setDiscussing(null)}
      />

      <ReplaysDialog
        mappoolId={mappoolId}
        target={replaysOf}
        canUpload={canUploadReplays}
        canManage={canManageReplays}
        onClose={() => setReplaysOf(null)}
      />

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
