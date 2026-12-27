"use client"

import {
  Badge,
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  Input,
  SlotChip,
  sortBySlot,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
  useIsMobile,
} from "@osutourney/ui"
import { gamemodeIndex, playedBeatmapStats } from "@osutourney/contracts"
import { IconCopy, IconDots, IconDownload, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { EntityThumb } from "@/components/entity"
import { FormField } from "@/components/form-field"
import { ListCount } from "@/components/list-filters"
import { SlotFilter } from "@/components/slot-filter"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { parseLineupEntries } from "@/features/sheets/lineup-utils"
import { teamSheetView } from "@/features/sheets/sheet-view"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { parseOsuMatchId } from "@/lib/osu-match"
import {
  coverUrlValue,
  beatmapPreviewUrl,
  formatBeatmapDuration,
  mpCommandsForBeatmap,
} from "@/lib/osu-beatmap"
import {
  comparePlaysByWinCondition,
  comfortChipStyle,
  normalizeAccuracyInput,
  resolveScoreColorStops,
  resolveScoreStopColor,
  scoreMetricValue,
  type WinCondition,
} from "@/lib/score-visuals"
import "./workspace-scores-grid.css"

type VotePref = "ban" | "protect" | "pick" | "none"
type MarkType = "ban" | "protect" | "pick"
type ScoreRow = Record<string, unknown> & {
  score?: number | null
  accuracy?: number | null
  combo?: number | null
}

type SheetPlayer = { id: string; name: string; avatar: string | null }

type RichBeatmap = {
  id: string
  title: string
  artist: string
  difficulty: string
  slot: string
  cover: string
  setId: string
  /** osu! beatmap id; `id` is ours when the map comes from a mappool. */
  osuId: string
  songUrl?: string
  bpm: string
  duration: string
  mods: unknown
  /** Per-slot ranking metric; empty inherits sheet/edition win condition. */
  rankingMetric?: WinCondition
}

function str(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value != null && value !== "") return String(value)
  }
  return ""
}

/** Mod group of a slot label: "HD2" -> "HD". */
function slotGroup(slot: string): string {
  return slot.trim().replace(/\d+$/, "").toUpperCase()
}

/** Columns are users: imported rows also carry the roster id in `player_id`. */
function playerId(row: Record<string, unknown>): string {
  return str(row, "user_id", "userId", "player_id", "playerId")
}

function scoreNumber(value: unknown): number | null {
  if (value == null || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** Input that commits after the user stops typing, without fighting remote updates. */
function DebouncedInput({
  value,
  onCommit,
  delay = 500,
  ...props
}: {
  value: string
  onCommit: (value: string) => void
  delay?: number
  className?: string
  style?: CSSProperties
  placeholder?: string
  disabled?: boolean
  type?: string
  min?: number | string
  max?: number | string
  title?: string
  "aria-label"?: string
}) {
  const [draft, setDraft] = useState(value)
  const committed = useRef(value)
  const commitRef = useRef(onCommit)

  useEffect(() => {
    commitRef.current = onCommit
  }, [onCommit])

  useEffect(() => {
    // A value that arrives while typing must not erase what is being typed.
    const before = committed.current
    committed.current = value
    setDraft((current) => (current === before ? value : current))
  }, [value])

  useEffect(() => {
    if (draft === committed.current) return
    const handle = window.setTimeout(() => {
      committed.current = draft
      commitRef.current(draft)
    }, delay)
    return () => window.clearTimeout(handle)
  }, [draft, delay])

  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  // Leaving the sheet before the delay still saves.
  useEffect(
    () => () => {
      if (draftRef.current === committed.current) return
      committed.current = draftRef.current
      commitRef.current(draftRef.current)
    },
    [],
  )

  return <Input {...props} value={draft} onChange={(event) => setDraft(event.target.value)} />
}

function readRankingMetric(raw: unknown): WinCondition | undefined {
  const value = String(raw ?? "").toLowerCase()
  if (value === "score" || value === "score_v2" || value === "accuracy" || value === "combo") {
    return value
  }
  return undefined
}

function readBeatmap(row: Record<string, unknown>): RichBeatmap {
  const meta = asRecord(row.metadata) ?? {}
  const slot = str(row, "beatmapSlot", "slot", "index")
  const played = playedBeatmapStats(meta, slot, row.mods ?? meta.mods)
  return {
    id: str(row, "beatmap_id", "beatmapId", "id"),
    title: str(row, "title", "beatmapTitle") || str(meta, "title"),
    artist: str(row, "artist", "beatmapArtistName") || str(meta, "artist"),
    difficulty: str(row, "difficulty", "version") || str(meta, "difficulty", "version"),
    slot,
    cover: str(row, "coverUrl", "cover_url") || str(meta, "coverUrl", "cover_url"),
    setId: str(row, "beatmapSetId", "beatmap_set_id") || str(meta, "beatmapSetId"),
    osuId: str(row, "osuBeatmapId", "osu_beatmap_id"),
    bpm: str(row, "bpm") || String(played.bpm ?? ""),
    duration:
      str(row, "totalLength", "length") ||
      (played.duration != null ? formatBeatmapDuration(played.duration) : ""),
    mods: row.mods ?? meta.mods,
    rankingMetric: readRankingMetric(
      row.rankingMetric ?? row.ranking_metric ?? meta.rankingMetric ?? meta.ranking_metric,
    ),
  }
}

function bestAndAvg(
  plays: ScoreRow[],
  winCondition: WinCondition,
) {
  if (plays.length === 0) return { best: null, bestPlay: null, avg: null }
  const sorted = [...plays].sort((a, b) => comparePlaysByWinCondition(winCondition, a, b))
  const values = plays
    .map((play) => scoreMetricValue(winCondition, play))
    .filter((value) => Number.isFinite(value) && value > 0)
  return {
    best: values.length ? Math.max(...values) : null,
    bestPlay: sorted[0] ?? null,
    avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
  }
}

function formatMetric(value: number | null, winCondition: WinCondition): string {
  if (value == null) return "—"
  if (winCondition === "accuracy") return `${(value * 100).toFixed(2)}%`
  return Math.round(value).toLocaleString()
}

export function WorkspaceScoresGrid({
  sheet,
  gamemode,
  userId,
  disabled,
  /** When set, only these beatmap ids render (active workspace round pool). */
  allowedBeatmapIds,
  /** Fill missing sheet maps from the active round's workspace details. */
  roundBeatmaps,
  onComfort,
  onVote,
  onMark,
  onComment,
  onSaveScores,
  onImport,
  onGenerateLineup,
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
    <Dialog
      open={importOpen}
      onOpenChange={(open) => {
        setImportOpen(open)
        if (!open) setImportError("")
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.importMatch")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <FormField
            label={t("dashboard:lobby.osuMatchId")}
            description={t("dashboard:sheets.importMatchHint")}
          >
            <Input
              value={matchInput}
              onChange={(event) => setMatchInput(event.target.value)}
              placeholder="https://osu.ppy.sh/community/matches/…"
            />
          </FormField>
          <label className="field">
            <Checkbox
              checked={replaceScores}
              onCheckedChange={(checked) => setReplaceScores(checked === true)}
            />{" "}
            {t("dashboard:sheets.replaceScores")}
          </label>
          {importError ? <Text className="text-destructive">{importError}</Text> : null}
          <Toolbar>
            <Button disabled={importing || !onImport} onClick={() => runImport()}>
              {importing ? t("dashboard:common.uploading") : t("dashboard:sheets.importRun")}
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )

  if (!view) return null

  if (allBeatmaps.length === 0) {
    return (
      <>
        <EmptyState
          title={t("dashboard:sheets.scoresGridEmptyTitle")}
          description={t("dashboard:sheets.scoresGridEmpty")}
        >
          {onImport && !disabled ? (
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              {t("dashboard:sheets.importMatch")}
            </Button>
          ) : null}
        </EmptyState>
        {importDialog}
      </>
    )
  }

  const isSelf = (player: SheetPlayer) =>
    userId != null && userId !== "" && String(userId) === player.id

  const renderPlayer = (player: SheetPlayer) => (
    <span className="sheet-grid__player" title={player.name}>
      <EntityThumb kind="avatar" name={player.name} src={player.avatar} />
      <span className="sheet-grid__player-name">{player.name}</span>
      {isSelf(player) ? <Badge variant="outline">{t("dashboard:sheets.availabilityMe")}</Badge> : null}
    </span>
  )

  const renderChoices = (
    label: string,
    selected: VotePref | null,
    onPick: (key: MarkType) => void,
  ) => (
    <div className="sheet-grid__choices" role="group" aria-label={label} title={label}>
      {markOptions.map((option) => (
        <button
          key={option.key}
          type="button"
          className={cn("sheet-grid__choice", `sheet-grid__choice--${option.key}`)}
          aria-pressed={selected === option.key}
          disabled={disabled}
          onClick={() => onPick(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )

  const renderMap = (bm: RichBeatmap) => {
    const mark = markMap.get(bm.id) ?? null
    const avg = averageComfort(bm.id)
    const preview = beatmapPreviewUrl(bm.songUrl, bm.setId)
    return (
      <div
        className="sheet-grid__map"
        style={
          bm.cover
            ? ({ ["--sheets-beatmap-cover" as string]: coverUrlValue(bm.cover) } as CSSProperties)
            : undefined
        }
      >
        <div className="sheet-grid__map-top">
          <SlotChip slot={bm.slot} colors={slotColors} />
          <span className="sheet-grid__map-name" title={bm.title || bm.id}>
            {bm.title || bm.id}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t("dashboard:common.actions")}
                />
              }
            >
              <IconDots className="icon icon--sm" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={!bm.osuId}
                onClick={() =>
                  copyText(mpCommandsForBeatmap(bm.osuId, bm.slot, { slotMods: bm.mods, mode: gamemodeIndex(gamemode) }))
                }
              >
                {t("dashboard:sheets.copyMp")}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!bm.osuId} onClick={() => copyText(bm.osuId)}>
                {t("dashboard:sheets.copyId")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <span className="sheet-grid__meta">
          {[bm.difficulty && `[${bm.difficulty}]`, bm.artist, bm.bpm && `${bm.bpm} BPM`, bm.duration]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {preview ? <AudioPlayer compact url={preview} /> : null}
        <div className="sheet-grid__map-foot">
          {renderChoices(t("dashboard:sheets.teamDecision"), mark, (key) =>
            onMark(bm.id, mark === key ? null : key),
          )}
          {avg != null ? (
            <Badge
              variant="outline"
              style={comfortChipStyle(avg)}
              title={t("dashboard:sheets.avgComfort")}
            >
              {avg.toFixed(1)}
            </Badge>
          ) : null}
        </div>
      </div>
    )
  }

  const renderPrep = (bm: RichBeatmap, player: SheetPlayer) => {
    const key = `${bm.id}:${player.id}`
    const comfort = comfortMap.get(key)
    const vote = voteMap.get(key) ?? "none"
    const comment = commentDrafts.get(key) ?? ""
    if (isSelf(player)) {
      return (
        <div className="sheet-grid__prep">
          <div className="sheet-grid__prep-row">
            <DebouncedInput
              className="sheet-grid__comfort"
              style={comfort != null ? comfortChipStyle(comfort) : undefined}
              value={comfort == null ? "" : String(comfort)}
              placeholder="–"
              aria-label={t("dashboard:sheets.comfort")}
              title={t("dashboard:sheets.comfort")}
              type="number"
              min={1}
              max={10}
              disabled={disabled}
              onCommit={(next) => {
                const n = Number(next)
                if (next.trim() && Number.isFinite(n)) {
                  onComfort(bm.id, Math.max(1, Math.min(10, Math.round(n))))
                }
              }}
            />
            {renderChoices(t("dashboard:sheets.vote"), vote, (option) =>
              onVote(bm.id, vote === option ? "none" : option),
            )}
          </div>
          <DebouncedInput
            className="sheet-grid__comment-input"
            value={comment}
            placeholder={t("dashboard:sheets.comment")}
            aria-label={t("dashboard:sheets.comment")}
            disabled={disabled}
            onCommit={(next) => onComment(bm.id, next.trim())}
          />
        </div>
      )
    }
    if (comfort == null && vote === "none" && !comment) {
      return <span className="sheet-grid__none">—</span>
    }
    return (
      <div className="sheet-grid__prep">
        <div className="sheet-grid__prep-row">
          {comfort != null ? (
            <Badge
              variant="outline"
              style={comfortChipStyle(comfort)}
              title={t("dashboard:sheets.comfort")}
            >
              {comfort}
            </Badge>
          ) : null}
          {vote !== "none" ? (
            <span className={`sheet-grid__vote sheet-grid__vote--${vote}`}>
              {voteOptions.find((option) => option.key === vote)?.label ?? vote}
            </span>
          ) : null}
        </div>
        {comment ? (
          <span className="sheet-grid__comment" title={comment}>
            {comment}
          </span>
        ) : null}
      </div>
    )
  }

  const renderLineupRow = (label: string, ids: string[] | undefined) =>
    ids?.length ? (
      <div className="sheet-grid__lineup-row">
        <span className="sheet-grid__meta">{label}</span>
        <span className="sheet-grid__lineup-names">
          {ids
            .map((id) => {
              const userKey = userByPlayer.get(id) ?? id
              return players.find((player) => player.id === userKey)?.name ?? id
            })
            .join(", ")}
        </span>
      </div>
    ) : null

  // Independent sheets have no lineups to show or generate.
  const showLineup = tab === "team" && (lineups.size > 0 || Boolean(onGenerateLineup && !disabled))
  const renderLineup = (bm: RichBeatmap) => {
    const lineup = lineups.get(bm.id)
    return (
      <div className="sheet-grid__lineup">
        {renderLineupRow(t("dashboard:sheets.starters"), lineup?.starter_player_ids)}
        {renderLineupRow(t("dashboard:sheets.substitutes"), lineup?.substitute_player_ids)}
        {onGenerateLineup && !disabled ? (
          <Button size="xs" variant="ghost" onClick={() => onGenerateLineup(bm.id)}>
            {t("dashboard:sheets.generateLineupForMap")}
          </Button>
        ) : null}
      </div>
    )
  }

  const renderScores = (bm: RichBeatmap, player: SheetPlayer) => {
    const metric = bm.rankingMetric ?? winCondition
    const stops = resolveScoreColorStops(
      metric,
      readEditionSettings(sheet?.settings).appearance.scoreColorStops,
    )
    const plays = scores.filter(
      (row) => str(row, "beatmap_id", "beatmapId") === bm.id && playerId(row) === player.id,
    )
    const { best, avg } = bestAndAvg(plays, metric)
    const bestColor = resolveScoreStopColor(best, stops)
    return (
      <div className="sheet-grid__scores">
        {plays.length > 1 ? (
          <span
            className="sheet-grid__score-best"
            style={bestColor ? { color: bestColor } : undefined}
            title={t("dashboard:sheets.best")}
          >
            {formatMetric(best, metric)}
          </span>
        ) : null}
        {plays.length > 1 ? (
          <span className="sheet-grid__meta">
            {t("dashboard:sheets.avg")}: {formatMetric(avg, metric)}
          </span>
        ) : null}
        <div className="sheet-grid__plays">
          {plays.length === 0 ? <span className="sheet-grid__none">—</span> : null}
          {plays.map((play, index) => {
            const value = scoreMetricValue(metric, play)
            const color = resolveScoreStopColor(value, stops)
            const scoreIndex = scores.indexOf(play)
            const accuracy = scoreNumber(play.accuracy)
            return (
              <Button
                key={String(play.id ?? index)}
                size="xs"
                variant="outline"
                disabled={disabled || !onSaveScores || scoreIndex < 0}
                style={color ? { color } : undefined}
                title={t("dashboard:sheets.scoreDetails")}
                onClick={() =>
                  setEditingScore({
                    index: scoreIndex,
                    beatmapId: bm.id,
                    playerId: player.id,
                    score: String(scoreNumber(play.score ?? play.score_v2) ?? ""),
                    accuracy: accuracy == null ? "" : String(Number((accuracy * 100).toFixed(2))),
                    combo: String(scoreNumber(play.combo ?? play.maxCombo) ?? ""),
                  })
                }
              >
                {formatMetric(value, metric)}
              </Button>
            )
          })}
          {onSaveScores && !disabled ? (
            <IconButton
              size="icon-xs"
              variant="ghost"
              aria-label={t("dashboard:sheets.addScore")}
              title={t("dashboard:sheets.addScore")}
              onClick={() =>
                setEditingScore({
                  index: null,
                  beatmapId: bm.id,
                  playerId: player.id,
                  score: "",
                  accuracy: "",
                  combo: "",
                })
              }
            >
              <IconPlus className="icon icon--sm" />
            </IconButton>
          ) : null}
        </div>
      </div>
    )
  }

  const renderCell = tab === "team" ? renderPrep : renderScores
  const mapCards = (
    <ul className="sheet-grid__cards">
      {beatmaps.map((bm) => (
        <li key={bm.id} className="sheet-grid__card">
          {renderMap(bm)}
          <dl className="sheet-grid__card-rows">
            {players.map((player) => (
              <div
                key={player.id}
                className={cn(
                  "sheet-grid__card-row",
                  tab === "team" && isSelf(player) && "sheet-grid__card-row--self",
                )}
              >
                <dt>{renderPlayer(player)}</dt>
                <dd>{renderCell(bm, player)}</dd>
              </div>
            ))}
          </dl>
          {showLineup ? renderLineup(bm) : null}
        </li>
      ))}
    </ul>
  )
  const mapTable = (
    <div className="sheet-grid__scroll">
      <table className="sheet-grid__table">
        <thead>
          <tr>
            <th className="sheet-grid__th sheet-grid__th--map">{t("dashboard:sheets.beatmap")}</th>
            {players.map((player) => (
              <th key={player.id} className="sheet-grid__th">
                {renderPlayer(player)}
              </th>
            ))}
            {showLineup ? (
              <th className="sheet-grid__th">{t("dashboard:sheets.lineup")}</th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {beatmaps.map((bm) => (
            <tr key={bm.id}>
              <td className="sheet-grid__td sheet-grid__td--map">{renderMap(bm)}</td>
              {players.map((player) => (
                <td
                  key={player.id}
                  className={cn("sheet-grid__td", isSelf(player) && "sheet-grid__td--self")}
                >
                  {renderCell(bm, player)}
                </td>
              ))}
              {showLineup ? <td className="sheet-grid__td">{renderLineup(bm)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="sheet-grid">
      <Tabs
        className="sheet-grid__body"
        value={tab}
        onValueChange={(value) => setTab(value === "scores" ? "scores" : "team")}
      >
        <div className="sheet-grid__toolbar">
          <TabsList>
            <TabsTrigger value="team">{t("dashboard:sheets.tabTeam")}</TabsTrigger>
            <TabsTrigger value="scores">{t("dashboard:sheets.tabScores")}</TabsTrigger>
          </TabsList>
          <Input
            className="sheet-grid__search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("dashboard:sheets.searchMaps")}
            aria-label={t("dashboard:sheets.searchMaps")}
          />
          <div className="sheet-grid__tools">
            <Button
              size="sm"
              variant="outline"
              disabled={!allBeatmaps.some((bm) => bm.osuId)}
              onClick={() =>
                copyText(
                  allBeatmaps
                    .map((bm) => mpCommandsForBeatmap(bm.osuId, bm.slot, { slotMods: bm.mods, mode: gamemodeIndex(gamemode) }))
                    .filter(Boolean)
                    .join("\n"),
                )
              }
            >
              <IconCopy className="icon icon--sm" />
              {t("dashboard:sheets.copyAllMp")}
            </Button>
            {onImport && !disabled ? (
              <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
                <IconDownload className="icon icon--sm" />
                {t("dashboard:sheets.importMatch")}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="sheet-grid__filters">
          {modGroups.length > 1 ? (
            <SlotFilter groups={modGroups} value={modGroup} colors={slotColors} onChange={setModGroup} />
          ) : null}
          <ListCount shown={beatmaps.length} total={allBeatmaps.length} />
        </div>

        <TabsContent value={tab}>
          {beatmaps.length === 0 ? (
            <Text muted>{t("dashboard:list.emptyFiltered")}</Text>
          ) : isMobile ? (
            mapCards
          ) : (
            mapTable
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(editingScore)}
        onOpenChange={(open) => !open && setEditingScore(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.scoreDetails")}</DialogTitle>
          </DialogHeader>
          {editingScore ? (
            <Stack spacing="tight">
              <Text muted>
                {[
                  allBeatmaps.find((bm) => bm.id === editingScore.beatmapId)?.title || editingScore.beatmapId,
                  players.find((player) => player.id === editingScore.playerId)?.name ?? editingScore.playerId,
                ].join(" · ")}
              </Text>
              {winCondition === "score" || winCondition === "score_v2" ? (
                <FormField label={t("dashboard:sheets.score")}>
                  <Input
                    type="number"
                    min={0}
                    value={editingScore.score}
                    onChange={(event) =>
                      setEditingScore({ ...editingScore, score: event.target.value })
                    }
                  />
                </FormField>
              ) : null}
              {winCondition === "accuracy" ? (
                <FormField
                  label={t("dashboard:sheets.accuracy")}
                  description={t("dashboard:sheets.accuracyHint")}
                >
                  <Input
                    value={editingScore.accuracy}
                    placeholder="98.5"
                    onChange={(event) =>
                      setEditingScore({ ...editingScore, accuracy: event.target.value })
                    }
                  />
                </FormField>
              ) : null}
              {winCondition === "combo" ? (
                <FormField label={t("dashboard:sheets.combo")}>
                  <Input
                    type="number"
                    min={0}
                    value={editingScore.combo}
                    onChange={(event) =>
                      setEditingScore({ ...editingScore, combo: event.target.value })
                    }
                  />
                </FormField>
              ) : null}
              <Toolbar>
                <Button
                  disabled={!onSaveScores}
                  onClick={() => {
                    if (!editingScore || !onSaveScores) return
                    const score = Number(editingScore.score) || 0
                    const accuracy = normalizeAccuracyInput(editingScore.accuracy) ?? 0
                    const combo = Number(editingScore.combo) || 0
                    const existing =
                      editingScore.index != null ? scores[editingScore.index] : undefined
                    const next: ScoreRow = {
                      ...(existing ?? {}),
                      beatmap_id: editingScore.beatmapId,
                      player_id: editingScore.playerId,
                      score,
                      score_v2: score,
                      accuracy,
                      combo,
                      maxCombo: combo,
                    }
                    const rows =
                      editingScore.index != null
                        ? scores.map((row, index) => (index === editingScore.index ? next : row))
                        : [...scores, next]
                    onSaveScores(rows)
                    onNotify?.(
                      t(
                        editingScore.index == null
                          ? "dashboard:sheets.scoreAdded"
                          : "dashboard:common.saved",
                      ),
                    )
                    setEditingScore(null)
                  }}
                >
                  {t("dashboard:common.save")}
                </Button>
                {editingScore.index != null ? (
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (!onSaveScores || editingScore.index == null) return
                      onSaveScores(scores.filter((_, index) => index !== editingScore.index))
                      onNotify?.(t("dashboard:sheets.scoreRemoved"))
                      setEditingScore(null)
                    }}
                  >
                    {t("dashboard:sheets.deleteScore")}
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setEditingScore(null)}>
                  {t("dashboard:common.cancel")}
                </Button>
              </Toolbar>
            </Stack>
          ) : null}
        </DialogContent>
      </Dialog>
      {importDialog}
    </div>
  )
}
