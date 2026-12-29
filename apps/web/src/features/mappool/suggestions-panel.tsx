"use client"

import type { SuggestionView } from "@osutourney/contracts"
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
} from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { voteSubject } from "@/features/community/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { addSuggestion, getMapRatings, listSuggestions, removeSuggestion, selectSuggestion } from "@/features/mappool/api"
import { BeatmapFormDialog, type BeatmapFormResult } from "@/features/mappool/beatmap-form-dialog"
import { SuggestionCard } from "@/features/mappool/suggestion-card"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"

const ALL = "all"
type Sort = "newest" | "slot" | "rating"
const NO_RATING = { average: null, count: 0, reviewers: [] }

/** Maps proposed for a pool, newest first: filter by mod, vote, discuss and select. */
export function SuggestionsPanel({
  mappoolId,
  canModify,
  base,
  slotColors,
  gamemode,
}: {
  mappoolId: string
  canModify: boolean
  /** Dashboard URL of the pool. */
  base: string
  slotColors?: Record<string, string> | null
  gamemode?: unknown
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = ["mappool-suggestions", mappoolId]
  const query = useQuery({ queryKey, queryFn: () => listSuggestions(mappoolId) })
  const [mod, setMod] = useState(ALL)
  const [sort, setSort] = useState<Sort>("newest")
  const [adding, setAdding] = useState(false)
  const ratings = useQuery({ queryKey: ["map-ratings", mappoolId], queryFn: () => getMapRatings(mappoolId) })
  const [busy, setBusy] = useState(false)

  const suggestions = query.data ?? []
  const mods = [...new Set(suggestions.map((row) => slotPrefixOf(row.slot)))]
  const filtered = mod === ALL ? suggestions : suggestions.filter((row) => slotPrefixOf(row.slot) === mod)
  const starsOf = (row: SuggestionView) => ratings.data?.[String(row.osuBeatmapId)]?.average ?? 0
  // The list comes newest first.
  const visible = sort === "slot"
    ? sortBySlot(filtered, (row) => row.slot)
    : sort === "rating" ? [...filtered].sort((a, b) => starsOf(b) - starsOf(a)) : filtered
  const refresh = () => qc.invalidateQueries({ queryKey })

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      await refresh()
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }

  async function suggest(map: BeatmapFormResult) {
    await addSuggestion(mappoolId, {
      osuBeatmapId: map.osuBeatmapId,
      slot: map.slot,
      mods: map.mods,
      note: map.note || undefined,
      comment: String(map.metadata.comment ?? "") || undefined,
    })
  }

  async function select(row: SuggestionView) {
    await run(async () => {
      const selected = await withSlotTakeover(feedback, t, (takeover) => selectSuggestion(mappoolId, row.id, takeover))
      if (!selected) return
      notify.success(t("dashboard:mappools.suggestionSelected"))
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["mappool", mappoolId] }),
        qc.invalidateQueries({ queryKey: ["mappool-beatmaps", mappoolId] }),
      ])
    })
  }

  async function remove(row: SuggestionView) {
    const ok = await feedback.confirm({
      title: t("dashboard:mappools.removeSuggestion"),
      description: row.title ?? row.slot,
      destructive: true,
    })
    if (ok) await run(() => removeSuggestion(mappoolId, row.id))
  }

  return (
    <Panel>
      <Panel.Header>
        <Stack row wrap style={{ alignItems: "center" }}>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:mappools.tabSuggestions")}</Text>
          <Text muted>{suggestions.length}</Text>
          {canModify ? (
            <Button size="sm" onClick={() => setAdding(true)}>
              <IconPlus size={14} aria-hidden />
              {t("dashboard:mappools.suggest")}
            </Button>
          ) : null}
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          {mods.length > 1 ? (
            <Segmented
              aria-label={t("dashboard:mappools.filterMods")}
              value={mod}
              onValueChange={setMod}
              options={[
                { value: ALL, label: t("dashboard:mappools.allMods") },
                ...mods.map((value) => ({ value, label: value })),
              ]}
            />
          ) : null}
          {suggestions.length > 1 ? (
            <Segmented
              aria-label={t("dashboard:mappools.sort")}
              value={sort}
              onValueChange={setSort}
              options={[
                { value: "newest", label: t("dashboard:mappools.sortNewest") },
                { value: "slot", label: t("dashboard:mappools.sortSlot") },
                { value: "rating", label: t("dashboard:mappools.sortRating") },
              ]}
            />
          ) : null}
          {query.isLoading ? <LoadingState /> : null}
          {!query.isLoading && !visible.length ? (
            <EmptyState title={t("dashboard:mappools.noSuggestions")} />
          ) : null}
          {visible.map((row) => (
            <SuggestionCard
              key={row.id}
              suggestion={row}
              href={`${base}/maps/${row.osuBeatmapId}?suggestion=${row.id}`}
              rating={ratings.data?.[String(row.osuBeatmapId)] ?? NO_RATING}
              votes={row.votes}
              slotColors={slotColors}
              busy={busy}
              canModify={canModify}
              onVote={(value) => void run(() => voteSubject({ type: "suggestion", key: String(row.id) }, value))}
              onSelect={() => void select(row)}
              onRemove={() => void remove(row)}
            />
          ))}
        </Stack>
      </Panel.Body>

      <BeatmapFormDialog
        mode="create"
        open={adding}
        onOpenChange={setAdding}
        save={suggest}
        suggesting
        slotColors={slotColors}
        gamemode={gamemode}
        onSaved={async () => {
          await refresh()
        }}
      />
    </Panel>
  )
}
