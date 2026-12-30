import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { upsertLocalBeatmap } from "../../lib/local/crud"
import type { LocalBeatmap, LocalEditionBundle } from "../../lib/local/schema"
import type { OsuBeatmapLookup, RefereeRemoteClient } from "../../lib/remote-api"
import { beatmapInput, lookupFromBeatmap } from "./local-hub-logic"
import type { HubDialog } from "./local-hub-types"

type BeatmapFormInput = {
  t: (key: RefereeMessageKey) => string
  remote: RefereeRemoteClient
  editionId: string
  bundle: LocalEditionBundle | null
  setDialog: (dialog: HubDialog) => void
  closeDialog: () => void
}

export function useLocalBeatmapForm({
  t,
  remote,
  editionId,
  bundle,
  setDialog,
  closeDialog,
}: BeatmapFormInput) {
  const [editingBeatmapId, setEditingBeatmapId] = useState<string | null>(null)
  const [beatmapSlot, setBeatmapSlot] = useState("")
  const [beatmapOsuId, setBeatmapOsuId] = useState("")
  const [beatmapPoolId, setBeatmapPoolId] = useState("")
  const [beatmapTb, setBeatmapTb] = useState(false)
  const [lookup, setLookup] = useState<OsuBeatmapLookup | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  function reset() {
    setLookup(null)
    setLookupError(null)
    setLookupBusy(false)
    setEditingBeatmapId(null)
  }

  function openBeatmap(poolId?: string, beatmap?: LocalBeatmap) {
    setEditingBeatmapId(beatmap?.id ?? null)
    setBeatmapSlot(beatmap?.slot ?? "")
    setBeatmapOsuId(
      beatmap?.osuBeatmapId != null ? String(beatmap.osuBeatmapId) : "",
    )
    setBeatmapTb(Boolean(beatmap?.tiebreaker))
    setLookup(beatmap ? lookupFromBeatmap(beatmap) : null)
    setLookupError(null)
    if (poolId) setBeatmapPoolId(poolId)
    else if (bundle?.mappools[0]) setBeatmapPoolId(bundle.mappools[0].id)
    setDialog("beatmap")
  }

  async function handleFetchBeatmap() {
    const id = beatmapOsuId.trim()
    if (!id) return
    setLookupBusy(true)
    setLookupError(null)
    try {
      const found = await remote.lookupOsuBeatmap(id)
      setLookup(found)
    } catch {
      setLookup(null)
      setLookupError(t("localFetchBeatmapFailed"))
    } finally {
      setLookupBusy(false)
    }
  }

  function handleSaveBeatmap() {
    if (!bundle || !beatmapSlot.trim() || !beatmapPoolId) return
    const existing = editingBeatmapId
      ? bundle.mappools
          .flatMap((pool) => pool.beatmaps)
          .find((bm) => bm.id === editingBeatmapId)
      : undefined
    upsertLocalBeatmap(
      editionId,
      beatmapPoolId,
      beatmapInput(
        {
          editingBeatmapId,
          slot: beatmapSlot,
          osuId: beatmapOsuId,
          tiebreaker: beatmapTb,
          lookup,
        },
        existing,
      ),
    )
    closeDialog()
  }

  return {
    editingBeatmapId,
    beatmapSlot,
    setBeatmapSlot,
    beatmapOsuId,
    setBeatmapOsuId,
    beatmapPoolId,
    setBeatmapPoolId,
    beatmapTb,
    setBeatmapTb,
    lookup,
    setLookup,
    lookupBusy,
    lookupError,
    setLookupError,
    reset,
    openBeatmap,
    handleFetchBeatmap,
    handleSaveBeatmap,
  }
}
