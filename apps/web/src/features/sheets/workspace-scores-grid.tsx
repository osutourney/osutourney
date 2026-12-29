"use client"

import { Badge, Button, cn, EmptyState, sortBySlot, useIsMobile } from '@osutourney/ui';
import { useMemo, useState } from 'react';
import { EntityThumb } from "@/components/entity"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { parseLineupEntries } from "@/features/sheets/lineup-utils"
import { teamSheetView } from "@/features/sheets/sheet-view"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { parseOsuMatchId } from "@/lib/osu-match"
import { beatmapPreviewUrl, formatBeatmapDuration } from '@/lib/osu-beatmap';
import { comfortChipStyle, resolveScoreColorStops, resolveScoreStopColor, type WinCondition } from '@/lib/score-visuals';
import "./workspace-scores-grid.css"
import { DebouncedInput } from './debounced-input';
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
  bestAndAvg,
} from './scores-grid-model';
import { ScoresImportDialog } from './scores-import-dialog';
import { ScoresMapHeading } from './scores-map-heading';
import { ScoresPlayerEntry } from './scores-player-entry';
import { ScoresToolbarTabs } from './scores-toolbar-tabs';
import { ScoresPasteDialog } from './scores-paste-dialog';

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
      <ScoresMapHeading
        bm={bm}
        slotColors={slotColors}
        t={t}
        copyText={copyText}
        gamemode={gamemode}
        preview={preview}
        renderChoices={renderChoices}
        mark={mark}
        onMark={onMark}
        avg={avg}
      />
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
      <ScoresPlayerEntry
        plays={plays}
        bestColor={bestColor}
        t={t}
        best={best}
        metric={metric}
        avg={avg}
        stops={stops}
        scores={scores}
        disabled={disabled}
        onSaveScores={onSaveScores}
        setEditingScore={setEditingScore}
        bm={bm}
        player={player}
      />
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
      <ScoresToolbarTabs
        tab={tab}
        setTab={setTab}
        t={t}
        search={search}
        setSearch={setSearch}
        allBeatmaps={allBeatmaps}
        copyText={copyText}
        gamemode={gamemode}
        onImport={onImport}
        disabled={disabled}
        setImportOpen={setImportOpen}
        modGroups={modGroups}
        modGroup={modGroup}
        slotColors={slotColors}
        setModGroup={setModGroup}
        beatmaps={beatmaps}
        isMobile={isMobile}
        mapCards={mapCards}
        mapTable={mapTable}
      />

      <ScoresPasteDialog
        editingScore={editingScore}
        setEditingScore={setEditingScore}
        t={t}
        allBeatmaps={allBeatmaps}
        players={players}
        winCondition={winCondition}
        onSaveScores={onSaveScores}
        scores={scores}
        onNotify={onNotify}
      />
      {importDialog}
    </div>
  )
}
