import type {
  RemoteBeatmap,
  RemoteLobby,
  RemoteMappool,
  RemoteMatch,
  RemotePlayer,
  RemoteRound,
  RemoteTeam,
  StaffEdition,
  StaffTournament,
} from "../remote-api"
import type {
  LocalBeatmap,
  LocalEditionBundle,
  LocalLobby,
  LocalMappool,
  LocalMatch,
  LocalPlayer,
  LocalTeam,
} from "./schema"

export function bundleToStaffTournament(bundle: LocalEditionBundle): StaffTournament {
  return {
    id: bundle.tournament.id,
    name: bundle.tournament.name,
    settings: { abbreviation: bundle.tournament.abbreviation },
    kind: "local",
  }
}

export function bundleToStaffEdition(bundle: LocalEditionBundle): StaffEdition {
  return {
    id: bundle.edition.id,
    name: bundle.edition.name,
    edition_name: bundle.edition.name,
    tournament_id: bundle.tournament.id,
    tournamentName: bundle.tournament.name,
    tournament: bundleToStaffTournament(bundle),
    status: "active",
    is_staff: true,
    involvement: "staff",
    staff_roles: ["referee"],
    settings: {
      match_rules: bundle.edition.matchRules,
      local: true,
    },
    matchRules: bundle.edition.matchRules,
    kind: "local",
  }
}

export function toRemoteTeam(team: LocalTeam): RemoteTeam {
  return {
    id: team.id,
    name: team.name,
    logo_url: team.logoUrl ?? null,
    captain_id: team.captainId ?? null,
    seed: team.seed ?? null,
  }
}

export function toRemotePlayer(player: LocalPlayer): RemotePlayer {
  const osuUsername = player.osuUsername ?? player.username
  return {
    id: player.id,
    team_id: player.teamId,
    username: player.username,
    osuUsername,
    osu_username: osuUsername,
    osuId: player.osuId ?? null,
    osu_id: player.osuId ?? null,
    discordId: player.discordId ?? null,
    discord_id: player.discordId ?? null,
    discordUsername: player.discordUsername ?? null,
    discord_username: player.discordUsername ?? null,
    isReserve: player.isReserve,
    user: {
      id: player.id,
      username: player.username,
      osuId: player.osuId ?? null,
      osuUsername,
      discordId: player.discordId ?? null,
      discordUsername: player.discordUsername ?? null,
    },
  }
}

export function toRemoteBeatmap(bm: LocalBeatmap): RemoteBeatmap {
  return {
    id: bm.id,
    osu_beatmap_id: bm.osuBeatmapId,
    osuBeatmapId: bm.osuBeatmapId,
    beatmap_id: bm.osuBeatmapId,
    beatmapId: bm.osuBeatmapId,
    beatmapSetId: bm.beatmapSetId,
    slot: bm.slot,
    mod: bm.mod,
    title: bm.title,
    artist: bm.artist,
    version: bm.version,
    diffName: bm.version,
    sr: bm.sr,
    bpm: bm.bpm,
    length: bm.length,
    coverUrl: bm.coverUrl,
    unbannable: bm.unbannable,
    unprotectable: bm.unprotectable,
    tiebreaker: bm.tiebreaker,
    metadata: {
      coverUrl: bm.coverUrl,
      beatmapSetId: bm.beatmapSetId,
      songUrl: bm.songUrl,
      mapper: bm.mapper,
      bpm: bm.bpm,
      duration: bm.length,
      cs: bm.cs,
      ar: bm.ar,
      od: bm.od,
      hp: bm.hp,
      maxCombo: bm.maxCombo,
      starRating: bm.sr,
    },
  }
}

export function toRemoteMappool(pool: LocalMappool): RemoteMappool {
  return {
    id: pool.id,
    name: pool.name,
    beatmaps: pool.beatmaps.map(toRemoteBeatmap),
  }
}

export function toRemoteMatch(match: LocalMatch, lobby?: LocalLobby): RemoteMatch {
  return {
    id: match.id,
    home_team_id: match.homeTeamId ?? lobby?.redTeamId ?? null,
    away_team_id: match.awayTeamId ?? lobby?.blueTeamId ?? null,
    status: match.status,
    result: match.result,
    round_id: match.id,
  }
}

export function toRemoteLobby(
  lobby: LocalLobby,
  editionId: string,
  match?: LocalMatch,
): RemoteLobby {
  const settings: Record<string, unknown> = {
    ...lobby.settings,
    match_rules: match?.rules ?? lobby.settings.match_rules,
    mappool_id: lobby.mappoolId ?? match?.mappoolId ?? null,
    red_team_id: lobby.redTeamId ?? null,
    blue_team_id: lobby.blueTeamId ?? null,
    team_ids: lobby.teamIds,
    ...(lobby.refereeUserId != null
      ? { referee_id: lobby.refereeUserId, referee_ids: [lobby.refereeUserId] }
      : {}),
  }
  return {
    id: lobby.id,
    name: lobby.name,
    status: lobby.status,
    externalId: lobby.externalId ?? null,
    external_id: lobby.externalId ?? null,
    match_id: lobby.matchId,
    matchId: lobby.matchId,
    edition_id: editionId,
    round_id: match?.id ?? lobby.matchId,
    settings,
  }
}

/** One synthetic round per match so MatchWorkspace can resolve mappool/rules. */
export function matchToRemoteRound(match: LocalMatch): RemoteRound {
  return {
    id: match.id,
    name: match.name,
    mappool_id: match.mappoolId,
    settings: {
      ...(match.rules ?? {}),
      draft: match.rules?.draft ?? {},
      format: match.format,
      mappool_id: match.mappoolId,
    },
  }
}

export function findLobbyEditionId(
  bundles: LocalEditionBundle[],
  lobbyId: string,
): string | null {
  for (const bundle of bundles) {
    if (bundle.lobbies.some((l) => l.id === lobbyId)) return bundle.edition.id
  }
  return null
}

export function findMatchEditionId(
  bundles: LocalEditionBundle[],
  matchId: string,
): string | null {
  for (const bundle of bundles) {
    if (bundle.matches.some((m) => m.id === matchId)) return bundle.edition.id
  }
  return null
}

export function locksFromMappool(pool: LocalMappool | undefined) {
  if (!pool) return { unbannable: [] as string[], unprotectable: [] as string[] }
  const unbannable: string[] = []
  const unprotectable: string[] = []
  let tiebreaker: string | undefined
  for (const bm of pool.beatmaps) {
    const id = bm.osuBeatmapId != null ? String(bm.osuBeatmapId) : bm.id
    if (bm.unbannable) unbannable.push(id)
    if (bm.unprotectable) unprotectable.push(id)
    if (bm.tiebreaker) tiebreaker = id
  }
  return { unbannable, unprotectable, ...(tiebreaker ? { tiebreaker } : {}) }
}
