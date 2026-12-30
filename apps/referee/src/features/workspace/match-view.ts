import { formatBanchoLobbyName } from "@osutourney/contracts/referee-helpers"
import type { RemotePlayer, RemoteTeam } from "../../lib/remote-api"

const FINISHED_STATUSES = ["finished", "completed", "closed", "forfeit"]

export function isLobbyFinished(status: unknown): boolean {
  return FINISHED_STATUSES.includes(String(status ?? ""))
}

export function teamSeed(team: RemoteTeam | undefined): number | null {
  return typeof team?.seed === "number" && team.seed > 0 ? Math.floor(team.seed) : null
}

export function teamRoster(players: RemotePlayer[], team: RemoteTeam | undefined): RemotePlayer[] {
  return team ? players.filter((p) => String(p.team_id) === String(team.id)) : []
}

export function qualifierTeamIdsOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((id) => String(id)).filter(Boolean)
}

export function qualifierColumns(ids: string[], teams: RemoteTeam[], players: RemotePlayer[]) {
  return ids.map((id) => {
    const team = teams.find((tm) => String(tm.id) === id)
    return {
      id,
      name: team?.name ?? id,
      side: null as "red" | "blue" | null,
      roster: players.filter((p) => String(p.team_id) === id),
      canRemove: true,
    }
  })
}

export function banchoLobbyNameFor(input: {
  abbreviation: string
  hasBothTeams: boolean
  redTeamName: string
  blueTeamName: string
  lobbyName: string | undefined
}): string {
  const { abbreviation, hasBothTeams, redTeamName, blueTeamName, lobbyName } = input
  if (hasBothTeams) {
    return formatBanchoLobbyName({ abbreviation, home: redTeamName, away: blueTeamName })
  }
  return lobbyName || formatBanchoLobbyName({ abbreviation, home: "Red", away: "Blue" })
}

/** The room of the tab's channel wins over the one stored in the lobby. */
export function resolveMpId(ircChannel: string | null, externalId: unknown): string | null {
  return (
    (ircChannel?.startsWith("#mp_") ? ircChannel.slice(4) : null) ??
    (externalId ? String(externalId) : null)
  )
}
