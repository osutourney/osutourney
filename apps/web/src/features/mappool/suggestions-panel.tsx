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
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { voteSubject } from "@/features/community/api"
import { ThreadDialog } from "@/features/community/thread-dialog"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { addSuggestion, listSuggestions, removeSuggestion, selectSuggestion } from "@/features/mappool/api"
import { BeatmapFormDialog, type BeatmapFormResult } from "@/features/mappool/beatmap-form-dialog"
import { ReplaysDialog, type ReplayTarget } from "@/features/mappool/replays-dialog"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"
import { formatDate } from "@/lib/format-date"
import { mpCommandsForBeatmap } from "@/lib/osu-beatmap"

const ALL = "all"

/** Maps proposed for a pool, newest first: filter by mod, vote, discuss and select. */
export function SuggestionsPanel({
  mappoolId,
  canModify,
  canUploadReplays,
  canManageReplays,
  slotColors,
  gamemode,
}: {
  mappoolId: string
  canModify: boolean
  canUploadReplays: boolean
  canManageReplays: boolean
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
  const [discussing, setDiscussing] = useState<SuggestionView | null>(null)
  const [replaysOf, setReplaysOf] = useState<ReplayTarget | null>(null)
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
                  <Button size="sm" variant="outline" onClick={() => setDiscussing(row)}>
                    {t("common:community.discuss")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setReplaysOf({
                      osuBeatmapId: row.osuBeatmapId,
                      title: `${row.slot} · ${row.title ?? row.osuBeatmapId}`,
                    })}
                  >
                    {t("dashboard:mappools.replays")}
                  </Button>
                  {command ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        void navigator.clipboard.writeText(command)
                        notify.success(t("dashboard:mappools.mpCopied"))
                      }}
                    >
                      !mp
                    </Button>
                  ) : null}
                  {canModify ? (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => void select(row)}>
                        {t("dashboard:mappools.selectSuggestion")}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(row)}>
                        {t("dashboard:common.delete")}
                      </Button>
                    </>
                  ) : null}
                </Stack>
              </Stack>
            )
          })}
        </Stack>
      </Panel.Body>

      <ThreadDialog
        subject={discussing ? { type: "pool_map", key: `${mappoolId}:${discussing.osuBeatmapId}` } : null}
        title={discussing ? `${discussing.slot} · ${discussing.title ?? discussing.osuBeatmapId}` : ""}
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
