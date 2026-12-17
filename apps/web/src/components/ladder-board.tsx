"use client"

import { Text } from "@osutourney/ui"
import { asRecord, asRecordArray } from "@/lib/format-record"
import "./ladder-board.css"

type BoardTeamView = {
  id: string
  name: string
  logoUrl: string | null
  position: number | null
  points: number
}

type BoardDivisionView = {
  id: string
  name: string
  color: string | null
  level: number
  capacity: number | null
  teams: BoardTeamView[]
}

function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value
  if (typeof value === "number") return String(value)
  return fallback
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function parseBoard(board: unknown): BoardDivisionView[] {
  const root = asRecord(board)
  return asRecordArray(root?.divisions).map((division) => ({
    id: asString(division.id),
    name: asString(division.name, "?"),
    color: typeof division.color === "string" ? division.color : null,
    level: asNumber(division.level, 1),
    capacity: division.capacity == null ? null : asNumber(division.capacity),
    teams: asRecordArray(division.teams).map((team) => ({
      id: asString(team.id),
      name: asString(team.name, "?"),
      logoUrl: typeof team.logo_url === "string" && team.logo_url ? team.logo_url : null,
      position: team.position == null ? null : asNumber(team.position),
      points: asNumber(team.points),
    })),
  }))
}

/** Read-only division standings board. */
export function LadderBoard({
  board,
  t,
  prefix,
}: {
  board: unknown
  t: (key: string, vars?: Record<string, string | number>) => string
  prefix: string
}) {
  const divisions = parseBoard(board)

  if (!divisions.length) {
    return <Text muted>{t(`${prefix}.empty`)}</Text>
  }

  return (
    <div className="ladder-board">
      <div className="ladder-board__scroll">
        <div className="ladder-board__columns">
          {divisions.map((division) => (
            <section
              key={division.id}
              className="ladder-board__column"
              style={division.color ? { borderTopColor: division.color } : undefined}
            >
              <header className="ladder-board__header">
                <div className="ladder-board__title-row">
                  <strong>{division.name}</strong>
                  <span className="ladder-board__level">
                    {t(`${prefix}.level`, { level: division.level })}
                  </span>
                </div>
                <div className="ladder-board__chips">
                  <span className="ladder-board__capacity">
                    {division.teams.length}
                    {division.capacity ? ` / ${division.capacity}` : ""}
                  </span>
                </div>
              </header>

              <div className="ladder-board__teams">
                {division.teams.length ? (
                  division.teams.map((team) => (
                    <article key={team.id} className="ladder-board__team">
                      <span className="ladder-board__rank">{team.position ?? "–"}</span>
                      {team.logoUrl ? (
                        <img src={team.logoUrl} alt="" className="ladder-board__logo" />
                      ) : null}
                      <div className="ladder-board__team-main">
                        <strong>{team.name}</strong>
                      </div>
                      <span className="ladder-board__points">{team.points}</span>
                    </article>
                  ))
                ) : (
                  <p className="ladder-board__empty">{t(`${prefix}.emptyDivision`)}</p>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
