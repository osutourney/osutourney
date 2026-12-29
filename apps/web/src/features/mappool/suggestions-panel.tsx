"use client"

import type { SuggestionView } from "@osutourney/contracts"
import {
  Button,
  EmptyState,
  EntityAvatar,
  LoadingState,
  Panel,
  Segmented,
  SlotChip,
  slotPrefixOf,
  Stack,
  Text,
} from "@osutourney/ui"
import { IconCheck, IconMessageCircle, IconPlus, IconTerminal2, IconTrash } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { voteSubject } from "@/features/community/api"
import { RatingSummary } from "@/features/community/stars"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { addSuggestion, getMapRatings, listSuggestions, removeSuggestion, selectSuggestion } from "@/features/mappool/api"
import { BeatmapFormDialog, type BeatmapFormResult } from "@/features/mappool/beatmap-form-dialog"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"
import { formatDate } from "@/lib/format-date"
import { mpCommandsForBeatmap } from "@/lib/osu-beatmap"

const ALL = "all"
const NO_RATING = { average: null, count: 0 }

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
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = ["mappool-suggestions", mappoolId]
  const query = useQuery({ queryKey, queryFn: () => listSuggestions(mappoolId) })
  const [mod, setMod] = useState(ALL)
  const [adding, setAdding] = useState(false)
  const ratings = useQuery({ queryKey: ["map-ratings", mappoolId], queryFn: () => getMapRatings(mappoolId) })
  const [busy, setBusy] = useState(false)

  const suggestions = query.data ?? []
  const mods = [...new Set(suggestions.map((row) => slotPrefixOf(row.slot)))]
  const visible = mod === ALL ? suggestions : suggestions.filter((row) => slotPrefixOf(row.slot) === mod)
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
    await addSuggestion(mappoolId, { osuBeatmapId: map.osuBeatmapId, slot: map.slot, mods: map.mods })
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
          {query.isLoading ? <LoadingState /> : null}
          {!query.isLoading && !visible.length ? (
            <EmptyState title={t("dashboard:mappools.noSuggestions")} />
          ) : null}
          {visible.map((row) => {
            const stars = row.starRatingMods ?? row.starRating
            const command = mpCommandsForBeatmap(row.osuBeatmapId, row.slot)
            return (
              <Stack key={row.id} spacing="tight">
                <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
                  <SlotChip slot={row.slot} colors={slotColors} />
                  <a href={`https://osu.ppy.sh/b/${row.osuBeatmapId}`} target="_blank" rel="noreferrer">
                    {row.artist ? `${row.artist} - ` : ""}
                    {row.title ?? row.osuBeatmapId}
                    {row.difficulty ? ` [${row.difficulty}]` : ""}
                  </a>
                  {stars != null ? <Text muted>★ {stars.toFixed(2)}</Text> : null}
                  {row.mapper ? <Text muted>{row.mapper}</Text> : null}
                </Stack>
                <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
                  {row.suggestedBy ? (
                    <>
                      <EntityAvatar
                        size="sm"
                        name={row.suggestedBy.username ?? "?"}
                        src={row.suggestedBy.avatarUrl}
                      />
                      <Text muted>{row.suggestedBy.username}</Text>
                    </>
                  ) : null}
                  <Text muted>{formatDate(row.createdAt, { locale: lng })}</Text>
                  {row.note ? <Text>{row.note}</Text> : null}
                </Stack>
                <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
                  <VoteButtons
                    votes={row.votes}
                    disabled={busy}
                    onVote={(value) =>
                      void run(() => voteSubject({ type: "suggestion", key: String(row.id) }, value))
                    }
                  />
                  <RatingSummary rating={ratings.data?.[String(row.osuBeatmapId)] ?? NO_RATING} />
                  <IconAction
                    label={t("dashboard:mappools.openMap")}
                    nativeButton={false}
                    render={<Link href={`${base}/maps/${row.osuBeatmapId}`} />}
                  >
                    <IconMessageCircle size={16} />
                  </IconAction>
                  {command ? (
                    <IconAction
                      label={t("dashboard:mappools.copyMp")}
                      onClick={() => {
                        void navigator.clipboard.writeText(command)
                        notify.success(t("dashboard:mappools.mpCopied"))
                      }}
                    >
                      <IconTerminal2 size={16} />
                    </IconAction>
                  ) : null}
                  {canModify ? (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => void select(row)}>
                        <IconCheck size={14} aria-hidden />
                        {t("dashboard:mappools.selectSuggestion")}
                      </Button>
                      <IconAction label={t("dashboard:common.delete")} disabled={busy} onClick={() => void remove(row)}>
                        <IconTrash size={16} />
                      </IconAction>
                    </>
                  ) : null}
                </Stack>
              </Stack>
            )
          })}
        </Stack>
      </Panel.Body>

      <BeatmapFormDialog
        mode="create"
        open={adding}
        onOpenChange={setAdding}
        save={suggest}
        slotColors={slotColors}
        gamemode={gamemode}
        onSaved={async () => {
          await refresh()
        }}
      />
    </Panel>
  )
}
