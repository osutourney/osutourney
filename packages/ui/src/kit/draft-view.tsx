"use client"

import { IconPencil } from "@tabler/icons-react"
import { useState, type ReactNode } from "react"
import { Button, IconButton } from "../components/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/dialog"
import { SlotChip } from "../components/slot-chip"
import { Toolbar } from "../components/toolbar"
import { cn } from "../lib/cn"
import { TeamButton, TeamTag, type DraftTeams, type TeamSide } from "./draft-team"
import { Text } from "./text"

type RowType = "protect" | "ban" | "pick" | "tiebreaker"
type ActionType = "protect" | "ban" | "pick"
type StarterRule = { outcome: "winner" | "loser"; map: number }

export type DraftViewRow = {
  key: number
  type: RowType
  state: "done" | "current" | "pending" | "skipped"
  side?: TeamSide
  index?: number
  slot?: string
  beatmap_id?: number
  awaitingResult?: boolean
  winner?: TeamSide
  played?: boolean
  starterRule?: StarterRule
}

export type DraftViewLog = {
  now:
    | { kind: "map"; action: ActionType; side?: TeamSide; secondBan: boolean; starterRule?: StarterRule }
    | { kind: "result"; tiebreaker: boolean; slot?: string; beatmap_id?: number }
    | { kind: "finished"; winner?: TeamSide }
    | { kind: "done" }
  sections: Array<{ key: number; type: RowType; secondBan: boolean; rows: DraftViewRow[] }>
}

export type DraftEditChange = {
  type: ActionType
  index: number
  beatmap_id?: number
  slot?: string
  winner?: TeamSide
}

/** A map offered when correcting an entry; `blocked` says why it cannot be taken. */
export type DraftEditOption = { beatmap_id: number; slot: string; title: string; blocked?: string }

export type DraftViewLabels = {
  turn: Record<ActionType, (team: string) => string>
  /** The side is still unknown, e.g. "Winner of map 2 starts". */
  turnByResult: (rule: StarterRule) => string
  whoStarts: string
  whoWon: (slot: string) => string
  wins: (team: string) => string
  won: (team: string) => string
  finished: (team: string) => string
  finishedTie: string
  noStep: string
  section: Record<RowType, string>
  secondBans: string
  pending: string
  skipped: string
  awaiting: string
  edit: (entry: string) => string
  editTitle: string
  editMap: string
  editWinner: string
  save: string
  cancel: string
}

type Shared = { teams: DraftTeams; labels: DraftViewLabels; mapTitle: (beatmapId: number) => string | undefined }

function NowBanner({
  log,
  teams,
  labels,
  mapTitle,
  locked,
  busy,
  starter,
  onStarter,
  onWinner,
  actions,
}: Shared & {
  log: DraftViewLog
  locked?: boolean
  busy?: boolean
  starter?: TeamSide
  onStarter?: (side: TeamSide) => void
  onWinner?: (side: TeamSide) => void
  actions?: ReactNode
}) {
  const now = log.now
  const pickSide = now.kind === "map" ? now.side ?? starter : undefined
  const side = now.kind === "finished" ? now.winner : pickSide
  const message = () => {
    if (now.kind === "done") return labels.noStep
    if (now.kind === "finished") return now.winner ? labels.finished(teams[now.winner].name) : labels.finishedTie
    if (now.kind === "result") return labels.whoWon(now.slot ?? "TB")
    if (side) return labels.turn[now.action](teams[side].name)
    return now.starterRule ? labels.turnByResult(now.starterRule) : labels.whoStarts
  }
  const title = now.kind === "result" && now.beatmap_id !== undefined ? mapTitle(now.beatmap_id) : undefined
  const choosingStarter = now.kind === "map" && !now.side && onStarter && !locked

  return (
    <div className={cn("draft-now", side && `team-side--${side}`)}>
      <div className="draft-now__head" role="status">
        {side ? <TeamTag side={side} team={teams[side]} /> : null}
        <strong className="draft-now__message">{message()}</strong>
        {title ? <Text muted>{title}</Text> : null}
      </div>
      {choosingStarter ? (
        <Toolbar>
          <Text muted>{labels.whoStarts}</Text>
          {(["red", "blue"] as const).map((value) => (
            <TeamButton
              key={value}
              side={value}
              team={teams[value]}
              pressed={starter === value}
              disabled={busy}
              onClick={() => onStarter(value)}
            />
          ))}
        </Toolbar>
      ) : null}
      {now.kind === "result" && onWinner && !locked ? (
        <Toolbar>
          {(["red", "blue"] as const).map((value) => (
            <TeamButton
              key={value}
              side={value}
              team={teams[value]}
              label={labels.wins(teams[value].name)}
              disabled={busy}
              onClick={() => onWinner(value)}
            />
          ))}
        </Toolbar>
      ) : null}
      {actions}
    </div>
  )
}

function Row({
  row,
  teams,
  labels,
  mapTitle,
  slotColors,
  onEdit,
}: Shared & { row: DraftViewRow; slotColors?: Record<string, string> | null; onEdit?: () => void }) {
  const title = row.beatmap_id !== undefined ? mapTitle(row.beatmap_id) : undefined
  const status = () => {
    if (row.state === "skipped") return labels.skipped
    if (row.awaitingResult) return labels.awaiting
    if (row.state === "pending") return labels.pending
    return undefined
  }
  const text = status()
  const byResult = !row.side && row.starterRule ? labels.turnByResult(row.starterRule) : undefined

  return (
    <li
      className={cn("draft-log__row", `is-${row.state}`, row.side && `team-side--${row.side}`)}
      aria-current={row.state === "current" ? "step" : undefined}
    >
      {row.side ? <TeamTag side={row.side} team={teams[row.side]} /> : null}
      {byResult ? <Text muted>{byResult}</Text> : null}
      {row.slot ? <SlotChip slot={row.slot} colors={slotColors} size="xs" /> : null}
      {title ? <span className="draft-log__title">{title}</span> : null}
      <span className="draft-log__end">
        {row.winner ? (
          <span className={cn("draft-log__winner", `team-side--${row.winner}`)}>
            {labels.won(teams[row.winner].name)}
          </span>
        ) : null}
        {text ? <Text muted>{text}</Text> : null}
        {onEdit ? (
          <IconButton
            size="icon-sm"
            variant="ghost"
            aria-label={labels.edit(`${labels.section[row.type]} ${row.slot ?? ""}`.trim())}
            onClick={onEdit}
          >
            <IconPencil aria-hidden />
          </IconButton>
        ) : null}
      </span>
    </li>
  )
}

function EditDialog({
  row,
  teams,
  labels,
  options,
  slotColors,
  winnerEditable,
  onClose,
  onSave,
}: Pick<Shared, "teams" | "labels"> & {
  row: DraftViewRow & { type: ActionType; index: number }
  options: DraftEditOption[]
  slotColors?: Record<string, string> | null
  winnerEditable: boolean
  onClose: () => void
  onSave: (change: DraftEditChange) => void | Promise<unknown>
}) {
  const [map, setMap] = useState(row.beatmap_id)
  const [winner, setWinner] = useState(row.winner)
  const mapChanged = map !== row.beatmap_id
  const winnerChanged = winnerEditable && winner !== row.winner

  async function save() {
    const option = options.find((item) => item.beatmap_id === map)
    await onSave({
      type: row.type,
      index: row.index,
      ...(mapChanged && option ? { beatmap_id: option.beatmap_id, slot: option.slot } : {}),
      ...(winnerChanged ? { winner } : {}),
    })
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.editTitle}</DialogTitle>
          {row.side ? <TeamTag side={row.side} team={teams[row.side]} /> : null}
        </DialogHeader>
        {winnerEditable ? (
          <fieldset className="draft-edit__group">
            <legend>{labels.editWinner}</legend>
            <Toolbar>
              {(["red", "blue"] as const).map((value) => (
                <TeamButton
                  key={value}
                  side={value}
                  team={teams[value]}
                  pressed={winner === value}
                  onClick={() => setWinner(value)}
                />
              ))}
            </Toolbar>
          </fieldset>
        ) : null}
        <fieldset className="draft-edit__group">
          <legend>{labels.editMap}</legend>
          <div className="draft-edit__maps">
            {options.map((option) => (
              <button
                key={option.beatmap_id}
                type="button"
                className={cn("draft-edit__map", map === option.beatmap_id && "is-pressed")}
                aria-pressed={map === option.beatmap_id}
                disabled={Boolean(option.blocked)}
                onClick={() => setMap(option.beatmap_id)}
              >
                <SlotChip slot={option.slot} colors={slotColors} />
                <span className="draft-edit__title">{option.title}</span>
                {option.blocked ? <span className="draft-edit__reason">{option.blocked}</span> : null}
              </button>
            ))}
          </div>
        </fieldset>
        <Toolbar>
          <Button disabled={!mapChanged && !winnerChanged} onClick={save}>
            {labels.save}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {labels.cancel}
          </Button>
        </Toolbar>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The whole draft in one view: what is asked for now, then the log of protects, bans and picks, where
 * every done entry can be corrected. `children` (the mappool) sit between the two.
 */
export function DraftView({
  log,
  score,
  teams,
  labels,
  mapTitle,
  slotColors,
  locked,
  busy,
  starter,
  onStarter,
  onWinner,
  editOptions,
  onEdit,
  winnerEditable = true,
  actions,
  children,
}: Shared & {
  log: DraftViewLog
  score: { red: number; blue: number }
  slotColors?: Record<string, string> | null
  locked?: boolean
  busy?: boolean
  /** Side chosen by hand when no map result says who starts. */
  starter?: TeamSide
  onStarter?: (side: TeamSide) => void
  onWinner?: (side: TeamSide) => void
  editOptions: (type: ActionType, index: number) => DraftEditOption[]
  onEdit?: (change: DraftEditChange) => void | Promise<unknown>
  /** Off where winners are recorded elsewhere (series, autoreferee). */
  winnerEditable?: boolean
  /** Undo, skip and the like, beside what is asked for. */
  actions?: ReactNode
  children?: ReactNode
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const row = log.sections.flatMap((section) => section.rows).find((item) => item.key === editing)
  const editable = (item: DraftViewRow) =>
    Boolean(onEdit) && item.state !== "skipped" && item.index !== undefined && item.type !== "tiebreaker"

  return (
    <div className="draft-view">
      <NowBanner
        log={log}
        teams={teams}
        labels={labels}
        mapTitle={mapTitle}
        locked={locked}
        busy={busy}
        starter={starter}
        onStarter={onStarter}
        onWinner={onWinner}
        actions={actions}
      />
      {children}
      <div className="draft-log">
        <div className="draft-log__score">
          <TeamTag side="red" team={teams.red} />
          <strong>
            {score.red} – {score.blue}
          </strong>
          <TeamTag side="blue" team={teams.blue} />
        </div>
        {log.sections.map((section) => (
          <section key={section.key} className={cn("draft-log__section", section.secondBan && "is-second-ban")}>
            <h4 className="draft-log__heading">
              {section.secondBan ? labels.secondBans : labels.section[section.type]}
            </h4>
            <ul className="draft-log__rows">
              {section.rows.map((item) => (
                <Row
                  key={item.key}
                  row={item}
                  teams={teams}
                  labels={labels}
                  mapTitle={mapTitle}
                  slotColors={slotColors}
                  onEdit={editable(item) ? () => setEditing(item.key) : undefined}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {row && editable(row) ? (
        <EditDialog
          row={row as DraftViewRow & { type: ActionType; index: number }}
          teams={teams}
          labels={labels}
          options={editOptions(row.type as ActionType, row.index!)}
          slotColors={slotColors}
          winnerEditable={winnerEditable && row.type === "pick" && Boolean(row.played)}
          onClose={() => setEditing(null)}
          onSave={onEdit!}
        />
      ) : null}
    </div>
  )
}
