import { useMemo } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { rosterDiscordMentions, type RemotePlayer, type RemoteTeam } from "../../lib/remote-api"
import {
  qualifierColumns,
  qualifierTeamIdsOf,
  teamRoster,
  teamSeed,
} from "./match-view"
import { lobbyList } from "@osutourney/contracts/lobby-settings"

type MatchTeamsInput = {
  t: (key: RefereeMessageKey) => string
  teams: RemoteTeam[] | undefined
  players: RemotePlayer[] | undefined
  homeTeamId: string | number | null | undefined
  awayTeamId: string | number | null | undefined
  /** `lobbies.settings` as stored. */
  storedSettings: unknown
  isQualifier: boolean
}

/** Both sides of a head to head match, or the columns of a qualifier lobby. */
export function useMatchTeams({
  t,
  teams: teamList,
  players: playerList,
  homeTeamId,
  awayTeamId,
  storedSettings,
  isQualifier,
}: MatchTeamsInput) {
  const teams = teamList ?? []
  const players = playerList ?? []
  const redTeam = teams.find((tm) => String(tm.id) === String(homeTeamId))
  const blueTeam = teams.find((tm) => String(tm.id) === String(awayTeamId))
  const redTeamName = redTeam?.name ?? t("teamRed")
  const blueTeamName = blueTeam?.name ?? t("teamBlue")

  const redRoster = teamRoster(players, redTeam)
  const blueRoster = teamRoster(players, blueTeam)

  const qualifierTeamIds = useMemo(
    () => qualifierTeamIdsOf(lobbyList(storedSettings, "team_ids")),
    [storedSettings],
  )
  const qualifierTeamColumns = useMemo(
    () => qualifierColumns(qualifierTeamIds, teams, players),
    [qualifierTeamIds, teams, players],
  )
  const h2hTeamColumns = useMemo(
    () => [
      {
        id: homeTeamId != null ? String(homeTeamId) : "red",
        name: redTeamName,
        side: "red" as const,
        roster: redRoster,
        canRemove: false,
      },
      {
        id: awayTeamId != null ? String(awayTeamId) : "blue",
        name: blueTeamName,
        side: "blue" as const,
        roster: blueRoster,
        canRemove: false,
      },
    ],
    [homeTeamId, awayTeamId, redTeamName, blueTeamName, redRoster, blueRoster],
  )

  const inviteHint = useMemo(() => {
    const mentions = rosterDiscordMentions(
      isQualifier
        ? qualifierTeamColumns.flatMap((col) => col.roster)
        : [...redRoster, ...blueRoster],
    )
    return mentions || undefined
  }, [isQualifier, qualifierTeamColumns, redRoster, blueRoster])

  return {
    teams,
    hasBothTeams: Boolean(redTeam && blueTeam),
    redTeamName,
    blueTeamName,
    redLogo: (redTeam?.logoUrl ?? redTeam?.logo_url) as string | null | undefined,
    blueLogo: (blueTeam?.logoUrl ?? blueTeam?.logo_url) as string | null | undefined,
    homeSeed: teamSeed(redTeam),
    awaySeed: teamSeed(blueTeam),
    qualifierTeamColumns,
    h2hTeamColumns,
    inviteHint,
  }
}
