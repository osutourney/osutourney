"use client"

import { sortBySlot, useIsMobile } from "@osutourney/ui"
import { useMemo, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { parseLineupEntries } from "@/features/sheets/lineup-utils"
import { teamSheetView } from "@/features/sheets/sheet-view"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { parseOsuMatchId } from "@/lib/osu-match"
import { formatBeatmapDuration } from "@/lib/osu-beatmap"
import { type WinCondition } from "@/lib/score-visuals"
import {
  type VotePref,
  type MarkType,
  type ScoreRow,
  type SheetPlayer,
  type RichBeatmap,
  str,
  slotGroup,
  playerId,
  scoreNumber,
  readRankingMetric,
  readBeatmap,
} from "./scores-grid-model"
import { ScoresImportDialog } from "./scores-import-dialog"

export function useWorkspaceScoresGrid({
  sheet,
  userId,
  allowedBeatmapIds,
  roundBeatmaps,
  onImport,
  onNotify,
}: {
  sheet: Record<string, unknown> | undefined
  /** Mode of the edition, for the `!mp map` of converted maps. */
  gamemode?: unknown
  /** Auth / roster ids may arrive as number from JSON bigint serialization. */
  userId?: string | number
  disabled?: boolean
  allowedBeatmapIds?: string[] | null
  roundBeatmaps?: Array<{
    id: string
    title: string
    artist: string
    difficulty: string
    slot: string
    cover: string
    setId: string
    osuId: string
    songUrl: string
    bpm: string
    length: number | null
    mods: unknown
    rankingMetric: string
  }>
  onComfort: (beatmapId: string, comfort: number) => void
  onVote: (beatmapId: string, vote: VotePref) => void
  onMark: (beatmapId: string, mark: MarkType | null) => void
  onComment: (beatmapId: string, comment: string) => void
  onSaveScores?: (scores: Array<Record<string, unknown>>) => void
  onImport?: (input: { osuMatchId: string; replace: boolean }) => Promise<{ imported: number }>
  onGenerateLineup?: (beatmapId: string) => void
  onNotify?: (message: string) => void
}) {
  const { t } = useSiteI18n()
  const isMobile = useIsMobile()
  const [tab, setTab] = useState<"team" | "scores">("team")
  const [importOpen, setImportOpen] = useState(false)
  const [matchInput, setMatchInput] = useState("")
  const [replaceScores, setReplaceScores] = useState(false)
  const [importError, setImportError] = useState("")
  const [importing, setImporting] = useState(false)
  const [editingScore, setEditingScore] = useState<{
    index: number | null
    beatmapId: string
    playerId: string
    score: string
    accuracy: string
    combo: string
  } | null>(null)
  const view = useMemo(() => teamSheetView(sheet), [sheet])

  const winCondition = useMemo<WinCondition>(() => {
    const raw = str(asRecord(sheet?.settings) ?? {}, "win_condition", "winCondition")
    return raw === "accuracy" || raw === "combo" || raw === "score" ? raw : "score_v2"
  }, [sheet])

  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(sheet?.settings)),
    [sheet],
  )

  const allBeatmaps = useMemo<RichBeatmap[]>(() => {
    if (!view) return []
    const map = new Map<string, RichBeatmap>()
    const rawMaps = [
      ...asRecordArray(view.meta.beatmaps),
      ...asRecordArray(view.meta.maps),
      ...asRecordArray(sheet?.beatmaps),
    ]
    for (const raw of rawMaps) {
      const parsed = readBeatmap(raw)
      if (!parsed.id) continue
      map.set(parsed.id, parsed)
    }
    // Before lineups and votes, which only know a map by its id.
    for (const row of roundBeatmaps ?? []) {
      if (!row.id) continue
      const saved = map.get(row.id)
      map.set(
        row.id,
        saved
          ? {
              ...saved,
              cover: saved.cover || row.cover,
              setId: saved.setId || row.setId,
              osuId: saved.osuId || row.osuId,
              songUrl: saved.songUrl || row.songUrl,
            }
          : {
              ...row,
              duration: row.length == null ? "" : formatBeatmapDuration(row.length),
              rankingMetric: readRankingMetric(row.rankingMetric),
            },
      )
    }
    for (const entry of parseLineupEntries(view.lineup)) {
      if (!entry.beatmap_id || map.has(entry.beatmap_id)) continue
      map.set(entry.beatmap_id, {
        id: entry.beatmap_id,
        title: entry.beatmapTitle,
        artist: entry.beatmapArtistName,
        difficulty: "",
        slot: entry.beatmapSlot,
        cover: str(entry.extra ?? {}, "coverUrl", "cover_url"),
        setId: str(entry.extra ?? {}, "beatmapSetId"),
        osuId: "",
        bpm: "",
        duration: "",
        mods: entry.extra?.mods,
      })
    }
    for (const list of [view.comforts, view.votes, view.marks]) {
      for (const row of list) {
        const id = str(row, "beatmap_id", "beatmapId")
        if (id && !map.has(id)) {
          map.set(id, {
            id,
            title: id,
            artist: "",
            difficulty: "",
            slot: "",
            cover: "",
            setId: "",
            osuId: "",
            bpm: "",
            duration: "",
            mods: undefined,
          })
        }
      }
    }
    let rows = sortBySlot([...map.values()], (bm) => bm.slot)
    if (allowedBeatmapIds != null) {
      const allow = new Set(allowedBeatmapIds.map(String))
      rows = rows.filter((bm) => allow.has(bm.id))
    }
    return rows
  }, [allowedBeatmapIds, roundBeatmaps, sheet, view])

  // Search + mod-group filter (NM, HD, ...) shared with the other list screens.
  const [search, setSearch] = useState("")
  const [modGroup, setModGroup] = useState("")
  const modGroups = useMemo(
    () => [...new Set(allBeatmaps.map((bm) => slotGroup(bm.slot)).filter(Boolean))],
    [allBeatmaps],
  )
  const beatmaps = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return allBeatmaps.filter((bm) => {
      if (modGroup && slotGroup(bm.slot) !== modGroup) return false
      if (!needle) return true
      return `${bm.title} ${bm.artist} ${bm.difficulty} ${bm.id} ${bm.slot}`
        .toLowerCase()
        .includes(needle)
    })
  }, [allBeatmaps, search, modGroup])

  const players = useMemo(() => {
    if (!view) return [] as SheetPlayer[]
    const map = new Map<string, SheetPlayer>()
    const selfId = userId != null && userId !== "" ? String(userId) : ""
    const members = [
      ...asRecordArray(view.meta.members),
      ...asRecordArray(view.meta.players),
      // Last: current names win over the ones an old sheet saved.
      ...asRecordArray(sheet?.members),
    ]
    for (const member of members) {
      const id = str(member, "user_id", "userId", "id", "player_id", "playerId")
      if (!id) continue
      map.set(id, {
        id,
        name: str(member, "osu_name", "osuName", "name", "username") || id.slice(0, 8),
        avatar: str(member, "osu_avatar", "avatar", "avatarUrl") || null,
      })
    }
    for (const list of [view.comforts, view.votes]) {
      for (const row of list) {
        const id = playerId(row)
        if (id && !map.has(id)) map.set(id, { id, name: id.slice(0, 8), avatar: null })
      }
    }
    if (selfId && !map.has(selfId)) {
      map.set(selfId, { id: selfId, name: selfId.slice(0, 8), avatar: null })
    }
    // Your own column first, next to the maps.
    return [...map.values()].sort((a, b) => Number(b.id === selfId) - Number(a.id === selfId))
  }, [sheet, userId, view])

  /** Lineups name roster ids. */
  const userByPlayer = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of asRecordArray(sheet?.members)) {
      const player = str(member, "player_id")
      const user = str(member, "user_id")
      if (player && user) map.set(player, user)
    }
    return map
  }, [sheet])

  const scores = useMemo<ScoreRow[]>(() => {
    if (!view) return []
    const dedicated = asRecordArray(view.scores)
    // `meta.scores` is only a fallback for sheets saved before the dedicated field existed.
    const legacy = dedicated.length ? [] : asRecordArray(view.meta.scores)
    return [...dedicated, ...legacy].map((row) => ({
      ...row,
      score: scoreNumber(row.score ?? row.score_v2),
      accuracy: scoreNumber(row.accuracy),
      combo: scoreNumber(row.combo ?? row.maxCombo),
    }))
  }, [view])

  const comfortMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of view?.comforts ?? []) {
      const value = scoreNumber(row.comfort ?? row.value)
      if (value == null) continue
      map.set(`${str(row, "beatmap_id", "beatmapId")}:${playerId(row)}`, value)
    }
    return map
  }, [view])

  const voteMap = useMemo(() => {
    const map = new Map<string, VotePref>()
    for (const row of view?.votes ?? []) {
      const vote = str(row, "vote", "preference") as VotePref
      if (vote) map.set(`${str(row, "beatmap_id", "beatmapId")}:${playerId(row)}`, vote)
    }
    return map
  }, [view])

  const markMap = useMemo(() => {
    const map = new Map<string, MarkType>()
    for (const row of view?.marks ?? []) {
      const mark = str(row, "mark") as MarkType
      if (mark) map.set(str(row, "beatmap_id", "beatmapId"), mark)
    }
    return map
  }, [view])

  const commentDrafts = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of view?.comments ?? []) {
      const key = `${str(row, "beatmap_id", "beatmapId")}:${playerId(row)}`
      map.set(key, str(row, "comment", "body"))
    }
    return map
  }, [view])

  const lineups = useMemo(() => {
    const map = new Map<string, ReturnType<typeof parseLineupEntries>[number]>()
    for (const entry of parseLineupEntries(view?.lineup)) {
      if (entry.beatmap_id) map.set(entry.beatmap_id, entry)
    }
    return map
  }, [view])

  const averageComfort = (beatmapId: string) => {
    const values = players
      .map((player) => comfortMap.get(`${beatmapId}:${player.id}`))
      .filter((value): value is number => value != null)
    if (values.length === 0) return null
    return values.reduce((sum, value) => sum + value, 0) / values.length
  }

  const voteOptions: Array<{ key: VotePref; label: string }> = [
    { key: "ban", label: t("dashboard:sheets.voteBan") },
    { key: "protect", label: t("dashboard:sheets.voteProtect") },
    { key: "pick", label: t("dashboard:sheets.votePick") },
  ]
  const markOptions: Array<{ key: MarkType; label: string }> = voteOptions.map((option) => ({
    key: option.key as MarkType,
    label: option.label,
  }))

  function copyText(text: string, message?: string) {
    void navigator.clipboard.writeText(text).then(
      () => onNotify?.(message ?? t("dashboard:sheets.copied")),
      () => undefined,
    )
  }

  async function runImport() {
    const osuMatchId = parseOsuMatchId(matchInput)
    if (!osuMatchId) {
      setImportError(t("dashboard:sheets.invalidMatchId"))
      return
    }
    if (!onImport) return
    setImporting(true)
    setImportError("")
    try {
      const result = await onImport({ osuMatchId, replace: replaceScores })
      if (result.imported === 0) setImportError(t("dashboard:sheets.importNoValidScores"))
      else setImportOpen(false)
    } catch (error) {
      setImportError(String(error))
    } finally {
      setImporting(false)
    }
  }

  const importDialog = (
    <ScoresImportDialog
      importOpen={importOpen}
      setImportOpen={setImportOpen}
      setImportError={setImportError}
      t={t}
      matchInput={matchInput}
      setMatchInput={setMatchInput}
      replaceScores={replaceScores}
      setReplaceScores={setReplaceScores}
      importError={importError}
      importing={importing}
      onImport={onImport}
      runImport={runImport}
    />
  )

  return {
    t,
    isMobile,
    tab,
    setTab,
    setImportOpen,
    editingScore,
    setEditingScore,
    view,
    winCondition,
    slotColors,
    allBeatmaps,
    search,
    setSearch,
    modGroup,
    setModGroup,
    modGroups,
    beatmaps,
    players,
    userByPlayer,
    scores,
    comfortMap,
    voteMap,
    markMap,
    commentDrafts,
    lineups,
    averageComfort,
    voteOptions,
    markOptions,
    copyText,
    importDialog,
  }
}
