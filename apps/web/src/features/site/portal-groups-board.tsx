"use client"

import { Heading, Panel, Text } from "@osutourney/ui"
import { useMemo } from "react"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { idOf, indexById, teamLogo, teamName, type PortalRow } from "./portal-data"
import { PortalTeamMark } from "./portal-team-mark"
import "./portal-cards.css"

export function isGroupBracket(bracket: PortalRow | undefined): boolean {
  if (!bracket) return false
  const type = String(bracket.type ?? bracket.kind ?? bracket.bracket_type ?? "").toLowerCase()
  const name = String(bracket.name ?? "").toLowerCase()
  return type.includes("group") || name.includes("group")
}

type Standing = { teamId: string; played: number; wins: number; losses: number }

function nodeState(node: PortalRow): PortalRow {
  return node.state && typeof node.state === "object" ? (node.state as PortalRow) : {}
}

/** Derive W/L standings from node results — no data beyond bracket nodes is assumed. */
function computeStandings(nodes: PortalRow[]): Standing[] {
  const table = new Map<string, Standing>()
  const entry = (teamId: string) => {
    let row = table.get(teamId)
    if (!row) {
      row = { teamId, played: 0, wins: 0, losses: 0 }
      table.set(teamId, row)
    }
    return row
  }
  for (const node of nodes) {
    const state = nodeState(node)
    const home = idOf(state.home_team_id)
    const away = idOf(state.away_team_id)
    const winner = idOf(state.winner_team_id)
    if (home) entry(home)
    if (away) entry(away)
    if (!winner || !home || !away) continue
    for (const id of [home, away]) {
      const row = entry(id)
      row.played += 1
      if (id === winner) row.wins += 1
      else row.losses += 1
    }
  }
  return [...table.values()].sort(
    (a, b) => b.wins - a.wins || a.losses - b.losses || a.teamId.localeCompare(b.teamId),
  )
}

/** Simple standings board for a group-stage bracket. */
export function PortalGroupsBoard({
  lng,
  bracket,
  nodes,
  teams,
}: {
  lng: string
  bracket: PortalRow
  nodes: PortalRow[]
  teams: PortalRow[]
}) {
  const { t } = useSiteI18n(lng)
  const teamIndex = useMemo(() => indexById(teams), [teams])
  const standings = useMemo(() => computeStandings(nodes), [nodes])

  return (
    <Panel variant="glass">
      <Panel.Header>
        <Heading level={3}>
          {t("edition.groupsBoard")} · {labelOf(bracket)}
        </Heading>
      </Panel.Header>
      <Panel.Body>
        {standings.length === 0 ? (
          <Text muted>{t("edition.groupsBoardEmpty")}</Text>
        ) : (
          <table className="portal-groups-board__table">
            <thead>
              <tr>
                <th>{t("edition.standingsTeam")}</th>
                <th>{t("edition.standingsPlayed")}</th>
                <th>{t("edition.standingsWins")}</th>
                <th>{t("edition.standingsLosses")}</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row, index) => {
                const team = teamIndex.get(row.teamId)
                return (
                  <tr key={row.teamId}>
                    <td>
                      <span className="portal-person">
                        <span className="portal-groups-board__rank">{index + 1}</span>
                        <PortalTeamMark
                          name={teamName(team, row.teamId)}
                          logo={teamLogo(team)}
                        />
                      </span>
                    </td>
                    <td>{row.played}</td>
                    <td>{row.wins}</td>
                    <td>{row.losses}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel.Body>
    </Panel>
  )
}
