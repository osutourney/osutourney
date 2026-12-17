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
  Input,
  Panel,
  SlotChip,
  sortBySlot,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconDots } from "@tabler/icons-react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import { EntityThumb } from "@/components/entity"
import { FormField } from "@/components/form-field"
import { ListCount } from "@/components/list-filters"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { parseLineupEntries } from "@/features/sheets/lineup-utils"
import { teamSheetView } from "@/features/sheets/sheet-view"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { parseOsuMatchId } from "@/lib/osu-match"
import {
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

type RichBeatmap = {
  id: string
  title: string
  artist: string
  difficulty: string
  slot: string
  cover: string
  setId: string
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

function playerId(row: Record<string, unknown>): string {
  return str(row, "player_id", "playerId", "user_id", "userId")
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
}) {
  const [draft, setDraft] = useState(value)
  const committed = useRef(value)
  const commitRef = useRef(onCommit)

  useEffect(() => {
    commitRef.current = onCommit
  }, [onCommit])

  useEffect(() => {
    setDraft(value)
    committed.current = value
  }, [value])

  useEffect(() => {
    if (draft === committed.current) return
    const handle = window.setTimeout(() => {
      committed.current = draft
      commitRef.current(draft)
    }, delay)
    return () => window.clearTimeout(handle)
  }, [draft, delay])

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
  return {
    id: str(row, "beatmap_id", "beatmapId", "id"),
    title: str(row, "title", "beatmapTitle") || str(meta, "title"),
    artist: str(row, "artist", "beatmapArtistName") || str(meta, "artist"),
    difficulty: str(row, "difficulty", "version") || str(meta, "difficulty", "version"),
    slot: str(row, "beatmapSlot", "slot", "index"),
    cover: str(row, "coverUrl", "cover_url") || str(meta, "coverUrl", "cover_url"),
    setId: str(row, "beatmapSetId", "beatmap_set_id") || str(meta, "beatmapSetId"),
    bpm: str(row, "bpm") || str(meta, "bpm"),
    duration:
      str(row, "totalLength", "length") ||
      (scoreNumber(meta.totalLength ?? meta.duration) != null
        ? formatBeatmapDuration(scoreNumber(meta.totalLength ?? meta.duration))
        : ""),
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
            bpm: "",
            duration: "",
            mods: undefined,
          })
        }
      }
    }
    for (const row of roundBeatmaps ?? []) {
      if (!row.id || map.has(row.id)) continue
      map.set(row.id, {
        id: row.id,
        title: row.title || row.id,
        artist: row.artist,
        difficulty: row.difficulty,
        slot: row.slot,
        cover: row.cover,
        setId: "",
        bpm: "",
        duration: "",
        mods: undefined,
      })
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
    if (!view) return [] as Array<{ id: string; name: string; avatar: string | null }>
    const map = new Map<string, { id: string; name: string; avatar: string | null }>()
    const selfId = userId != null && userId !== "" ? String(userId) : ""
    const members = [
      ...asRecordArray(sheet?.members),
      ...asRecordArray(view.meta.members),
      ...asRecordArray(view.meta.players),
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
    return [...map.values()]
  }, [sheet, userId, view])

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

  const commentMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of view?.comments ?? []) {
      const id = str(row, "beatmap_id", "beatmapId")
      if (id) map.set(id, (map.get(id) ?? 0) + 1)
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
      <Stack spacing="loose">
        <Toolbar>
          {onImport && !disabled ? (
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              {t("dashboard:sheets.importMatch")}
            </Button>
          ) : null}
        </Toolbar>
        <Panel>
          <Panel.Body>
            <Text muted>{t("dashboard:sheets.scoresGridEmpty")}</Text>
          </Panel.Body>
        </Panel>
        {importDialog}
      </Stack>
    )
  }

  const renderLineupThumbs = (ids: string[] | undefined) => {
    if (!ids?.length) {
      return <span className="sheets-workspace-scores-grid__lineup-empty">—</span>
    }
    return (
      <div className="sheets-workspace-scores-grid__lineup">
        {ids.map((id) => {
          const player = players.find((p) => p.id === id)
          return (
            <EntityThumb
              key={id}
              kind="avatar"
              name={player?.name ?? id.slice(0, 8)}
              src={player?.avatar ?? null}
            />
          )
        })}
      </div>
    )
  }

  const renderBeatmapCell = (bm: RichBeatmap) => {
    const mark = markMap.get(bm.id) ?? null
    const avg = averageComfort(bm.id)
    const preview = beatmapPreviewUrl(null, bm.setId || bm.id)
    const cover = bm.cover || null
    return (
      <div
        className="sheets-workspace-scores-grid__beatmap-cell"
        style={cover ? ({ ["--sheets-beatmap-cover" as string]: `url(${cover})` } as CSSProperties) : undefined}
      >
        <div className="sheets-workspace-scores-grid__beatmap-body">
          <div className="sheets-workspace-scores-grid__beatmap-top">
            <div className="sheets-workspace-scores-grid__beatmap-title">
              <SlotChip slot={bm.slot} colors={slotColors} />
              <span className="sheets-workspace-scores-grid__beatmap-name">
                {bm.title || bm.id}
                {bm.difficulty ? ` [${bm.difficulty}]` : ""}
              </span>
              <span className="sheets-workspace-scores-grid__beatmap-meta">
                {[bm.artist, bm.bpm && `${bm.bpm} BPM`, bm.duration].filter(Boolean).join(" · ")}
              </span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t("dashboard:common.actions")}
                  />
                }
              >
                <IconDots className="icon icon--sm" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {preview ? (
                  <DropdownMenuItem onClick={() => window.open(preview, "_blank", "noopener,noreferrer")}>
                    {t("dashboard:sheets.preview")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() =>
                    copyText(mpCommandsForBeatmap(bm.id, bm.slot, { slotMods: bm.mods }))
                  }
                >
                  MP
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => copyText(bm.id)}>
                  {t("dashboard:sheets.copyId")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="sheets-workspace-scores-grid__beatmap-actions">
            <div className="sheets-workspace-scores-grid__mark-buttons">
              {markOptions.map((option) => (
                <Button
                  key={option.key}
                  type="button"
                  size="sm"
                  variant={mark === option.key ? "default" : "outline"}
                  className={cn(
                    "sheets-workspace-scores-grid__mark-button",
                    `sheets-workspace-scores-grid__mark-button--${option.key}`,
                    mark === option.key && "sheets-workspace-scores-grid__mark-button--active",
                  )}
                  disabled={disabled}
                  onClick={() => onMark(bm.id, mark === option.key ? null : option.key)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            {avg != null ? (
              <Badge variant="outline" style={comfortChipStyle(avg)} title={t("dashboard:sheets.avgComfort")}>
                {avg.toFixed(1)}
              </Badge>
            ) : null}
            {commentMap.get(bm.id) ? (
              <Badge variant="outline" title={t("dashboard:sheets.comment")}>
                {commentMap.get(bm.id)}
              </Badge>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  return (
    <Stack spacing="loose" className="sheets-workspace-scores-grid">
      <div className="sheets-workspace-scores-grid__toolbar">
        <Tabs value={tab} onValueChange={(value) => setTab(value === "scores" ? "scores" : "team")}>
          <TabsList>
            <TabsTrigger value="team">{t("dashboard:sheets.tabTeam")}</TabsTrigger>
            <TabsTrigger value="scores">{t("dashboard:sheets.tabScores")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Toolbar>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("dashboard:sheets.searchMaps")}
            style={{ minWidth: "12rem" }}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              copyText(
                allBeatmaps
                  .map((bm) => mpCommandsForBeatmap(bm.id, bm.slot, { slotMods: bm.mods }))
                  .join("\n"),
              )
            }
          >
            {t("dashboard:sheets.copyAllMp")}
          </Button>
          {onImport && !disabled ? (
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              {t("dashboard:sheets.importMatch")}
            </Button>
          ) : null}
        </Toolbar>
      </div>

      <div className="sheets-workspace-scores-grid__mod-tabs">
        <Button
          size="sm"
          variant={modGroup === "" ? "default" : "outline"}
          onClick={() => setModGroup("")}
        >
          {t("dashboard:sheets.filterModsAll")}
        </Button>
        {modGroups.map((group) => (
          <Button
            key={group}
            size="sm"
            variant={modGroup === group ? "default" : "outline"}
            onClick={() => setModGroup(group)}
          >
            {group}
          </Button>
        ))}
      </div>

      <ListCount shown={beatmaps.length} total={allBeatmaps.length} />
      {beatmaps.length === 0 ? (
        <Text muted>{t("dashboard:list.emptyFiltered")}</Text>
      ) : null}

      <Tabs value={tab} onValueChange={(value) => setTab(value === "scores" ? "scores" : "team")}>
        <TabsContent value="team">
          <div className="sheets-workspace-scores-grid__scroll">
          <table className="sheets-workspace-scores-grid__table">
            <thead>
              <tr>
                <th className="sheets-workspace-scores-grid__th sheets-workspace-scores-grid__th--sticky">
                  {t("dashboard:sheets.beatmap")}
                </th>
                <th className="sheets-workspace-scores-grid__th sheets-workspace-scores-grid__th--sticky-main">
                  {t("dashboard:sheets.starters")}
                </th>
                <th className="sheets-workspace-scores-grid__th sheets-workspace-scores-grid__th--sticky-sub">
                  {t("dashboard:sheets.substitutes")}
                </th>
                {players.map((player) => (
                  <th key={player.id} className="sheets-workspace-scores-grid__th">
                    <span className="sheets-workspace-scores-grid__player">
                      <EntityThumb kind="avatar" name={player.name} src={player.avatar} />
                      {player.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {beatmaps.map((bm) => {
                const lineup = lineups.get(bm.id)
                return (
                  <tr key={bm.id}>
                    <td className="sheets-workspace-scores-grid__td sheets-workspace-scores-grid__td--sticky">
                      {renderBeatmapCell(bm)}
                    </td>
                    <td className="sheets-workspace-scores-grid__td sheets-workspace-scores-grid__td--sticky-main">
                      <Stack spacing="tight">
                        {renderLineupThumbs(lineup?.starter_player_ids)}
                        {onGenerateLineup && !disabled ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onGenerateLineup(bm.id)}
                          >
                            {t("dashboard:sheets.generateLineupForMap")}
                          </Button>
                        ) : null}
                      </Stack>
                    </td>
                    <td className="sheets-workspace-scores-grid__td sheets-workspace-scores-grid__td--sticky-sub">
                      {renderLineupThumbs(lineup?.substitute_player_ids)}
                    </td>
                    {players.map((player) => {
                      const isSelf =
                        userId != null && userId !== "" && String(userId) === player.id
                      const key = `${bm.id}:${player.id}`
                      const comfort = comfortMap.get(key)
                      const vote = voteMap.get(key) ?? "none"
                      return (
                        <td key={player.id} className="sheets-workspace-scores-grid__td">
                          {isSelf ? (
                            <Stack spacing="tight">
                              <DebouncedInput
                                key={`${key}:${comfort ?? ""}`}
                                className="sheets-workspace-scores-grid__comfort-input"
                                style={comfort != null ? comfortChipStyle(comfort) : undefined}
                                value={comfort == null ? "" : String(comfort)}
                                placeholder="1–10"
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
                              <div className="sheets-workspace-scores-grid__mark-buttons">
                                {voteOptions.map((option) => (
                                  <Button
                                    key={option.key}
                                    type="button"
                                    size="sm"
                                    variant={vote === option.key ? "default" : "outline"}
                                    className={cn(
                                      "sheets-workspace-scores-grid__mark-button",
                                      `sheets-workspace-scores-grid__mark-button--${option.key}`,
                                      vote === option.key &&
                                        "sheets-workspace-scores-grid__mark-button--active",
                                    )}
                                    disabled={disabled}
                                    onClick={() =>
                                      onVote(bm.id, vote === option.key ? "none" : option.key)
                                    }
                                  >
                                    {option.label}
                                  </Button>
                                ))}
                              </div>
                              <DebouncedInput
                                value={commentDrafts.get(key) ?? ""}
                                placeholder={t("dashboard:sheets.comment")}
                                disabled={disabled}
                                onCommit={(next) => onComment(bm.id, next.trim())}
                              />
                            </Stack>
                          ) : (
                            <Text muted className="sheets-workspace-scores-grid__beatmap-meta">
                              {comfort != null
                                ? `${t("dashboard:sheets.comfort")}: ${comfort}`
                                : "—"}
                              {vote !== "none" ? ` · ${vote}` : ""}
                            </Text>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        </TabsContent>

        <TabsContent value="scores">
          <div className="sheets-workspace-scores-grid__scroll">
          <table className="sheets-workspace-scores-grid__table">
            <thead>
              <tr>
                <th className="sheets-workspace-scores-grid__th sheets-workspace-scores-grid__th--sticky">
                  {t("dashboard:sheets.beatmap")}
                </th>
                {players.map((player) => (
                  <th key={player.id} className="sheets-workspace-scores-grid__th">
                    <span className="sheets-workspace-scores-grid__player">
                      <EntityThumb kind="avatar" name={player.name} src={player.avatar} />
                      {player.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {beatmaps.map((bm) => {
                const rowMetric = bm.rankingMetric ?? winCondition
                const rowStops = resolveScoreColorStops(
                  rowMetric,
                  readEditionSettings(sheet?.settings).appearance.scoreColorStops,
                )
                return (
                <tr key={bm.id}>
                  <td className="sheets-workspace-scores-grid__td sheets-workspace-scores-grid__td--sticky">
                    {renderBeatmapCell(bm)}
                  </td>
                  {players.map((player) => {
                    const plays = scores.filter(
                      (row) =>
                        str(row, "beatmap_id", "beatmapId") === bm.id &&
                        playerId(row) === player.id,
                    )
                    const { best, avg } = bestAndAvg(plays, rowMetric)
                    const bestColor = resolveScoreStopColor(best, rowStops)
                    return (
                      <td key={player.id} className="sheets-workspace-scores-grid__td">
                        <div className="sheets-workspace-scores-grid__score-stats">
                          <Text
                            className="sheets-workspace-scores-grid__score-best"
                            style={bestColor ? { color: bestColor } : undefined}
                          >
                            {t("dashboard:sheets.best")}: {formatMetric(best, rowMetric)}
                          </Text>
                          <Text muted>
                            {t("dashboard:sheets.avg")}: {formatMetric(avg, rowMetric)}
                          </Text>
                        </div>
                        <Toolbar>
                          {plays.map((play, index) => {
                            const value = scoreMetricValue(rowMetric, play)
                            const color = resolveScoreStopColor(value, rowStops)
                            const scoreIndex = scores.indexOf(play)
                            return (
                              <Button
                                key={String(play.id ?? index)}
                                size="sm"
                                variant="ghost"
                                disabled={disabled || !onSaveScores || scoreIndex < 0}
                                style={color ? { color } : undefined}
                                onClick={() => {
                                  setEditingScore({
                                    index: scoreIndex,
                                    beatmapId: bm.id,
                                    playerId: player.id,
                                    score: String(scoreNumber(play.score ?? play.score_v2) ?? ""),
                                    accuracy: String(
                                      scoreNumber(play.accuracy) == null
                                        ? ""
                                        : Math.round((scoreNumber(play.accuracy) ?? 0) * 100),
                                    ),
                                    combo: String(scoreNumber(play.combo ?? play.maxCombo) ?? ""),
                                  })
                                }}
                              >
                                {formatMetric(value, rowMetric)}
                              </Button>
                            )
                          })}
                          {onSaveScores && !disabled ? (
                            <Button
                              size="sm"
                              variant="outline"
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
                              {t("dashboard:sheets.addScore")}
                            </Button>
                          ) : null}
                        </Toolbar>
                      </td>
                    )
                  })}
                </tr>
                )
              })}
            </tbody>
          </table>
          </div>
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
                {editingScore.beatmapId} · {editingScore.playerId}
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
    </Stack>
  )
}
