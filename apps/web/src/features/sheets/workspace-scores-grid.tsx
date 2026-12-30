"use client"

import {
  Badge,
  Button,
  cn,
  EmptyState,
} from "@osutourney/ui"
import { EntityThumb } from "@/components/entity"
import { readEditionSettings } from "@/features/settings/config"
import { beatmapPreviewUrl } from "@/lib/osu-beatmap"
import { comfortChipStyle, resolveScoreColorStops, resolveScoreStopColor } from "@/lib/score-visuals"
import { DebouncedInput } from "./debounced-input"
import {
  type VotePref,
  type MarkType,
  type SheetPlayer,
  type RichBeatmap,
  str,
  playerId,
  bestAndAvg,
} from "./scores-grid-model"
import { ScoresMapHeading } from "./scores-map-heading"
import { ScoresPlayerEntry } from "./scores-player-entry"
import { ScoresToolbarTabs } from "./scores-toolbar-tabs"
import { ScoresPasteDialog } from "./scores-paste-dialog"
import { useWorkspaceScoresGrid } from "./use-workspace-scores-grid"
import "./workspace-scores-grid.css"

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
  const {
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
  } = useWorkspaceScoresGrid({ sheet, gamemode, userId, disabled, allowedBeatmapIds, roundBeatmaps, onComfort, onVote, onMark, onComment, onSaveScores, onImport, onGenerateLineup, onNotify })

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
