import {
  newLocalId,
  nowIso,
  type LocalBeatmap,
  type LocalDraftRules,
  type LocalMatchFormat,
  type LocalMatchRules,
  type LocalMappool,
  type LocalPlayer,
  type LocalTeam,
} from "./schema"
import { updateLocalBundle } from "./store"

export function renameLocalEdition(
  editionId: string,
  input: { editionName?: string; tournamentName?: string; abbreviation?: string },
) {
  return updateLocalBundle(editionId, (b) => {
    if (input.editionName?.trim()) b.edition.name = input.editionName.trim()
    if (input.tournamentName?.trim()) b.tournament.name = input.tournamentName.trim()
    if (input.abbreviation !== undefined) {
      b.tournament.abbreviation = input.abbreviation.trim() || undefined
    }
    return b
  })
}

export function upsertLocalTeam(
  editionId: string,
  input: { id?: string; name: string; captainId?: string | null },
): LocalTeam {
  const id = input.id ?? newLocalId()
  let saved: LocalTeam = {
    id,
    name: input.name.trim(),
    captainId: input.captainId ?? null,
    logoUrl: null,
    seed: null,
  }
  updateLocalBundle(editionId, (b) => {
    const existing = b.teams.find((t) => t.id === id)
    if (existing) {
      existing.name = input.name.trim()
      if (input.captainId !== undefined) existing.captainId = input.captainId
      saved = { ...existing }
    } else {
      b.teams.push(saved)
    }
    return b
  })
  return saved
}

export function removeLocalTeam(editionId: string, teamId: string) {
  return updateLocalBundle(editionId, (b) => ({
    ...b,
    teams: b.teams.filter((t) => t.id !== teamId),
    players: b.players.map((p) =>
      p.teamId === teamId ? { ...p, teamId: null } : p,
    ),
  }))
}

export function upsertLocalPlayer(
  editionId: string,
  input: {
    id?: string
    teamId: string | null
    username: string
    osuId?: string | null
    osuUsername?: string | null
    discordId?: string | null
    discordUsername?: string | null
    isReserve?: boolean
  },
): LocalPlayer {
  const id = input.id ?? newLocalId()
  const username = input.username.trim()
  const player: LocalPlayer = {
    id,
    teamId: input.teamId,
    username,
    osuId: input.osuId?.trim() || null,
    osuUsername: (input.osuUsername ?? username).trim() || username,
    discordId: input.discordId?.trim() || null,
    discordUsername: input.discordUsername?.trim() || null,
    isReserve: input.isReserve,
  }
  updateLocalBundle(editionId, (b) => {
    const idx = b.players.findIndex((p) => p.id === id)
    if (idx >= 0) b.players[idx] = player
    else b.players.push(player)
    return b
  })
  return player
}

export function removeLocalPlayer(editionId: string, playerId: string) {
  return updateLocalBundle(editionId, (b) => ({
    ...b,
    players: b.players.filter((p) => p.id !== playerId),
    teams: b.teams.map((team) =>
      team.captainId === playerId ? { ...team, captainId: null } : team,
    ),
  }))
}

export function upsertLocalMappool(
  editionId: string,
  input: { id?: string; name: string; beatmaps?: LocalBeatmap[] },
): LocalMappool {
  const id = input.id ?? newLocalId()
  const pool: LocalMappool = {
    id,
    name: input.name.trim(),
    beatmaps: input.beatmaps ?? [],
  }
  updateLocalBundle(editionId, (b) => {
    const idx = b.mappools.findIndex((m) => m.id === id)
    if (idx >= 0) {
      b.mappools[idx] = {
        ...pool,
        beatmaps: input.beatmaps ?? b.mappools[idx]!.beatmaps,
      }
    } else {
      b.mappools.push(pool)
    }
    return b
  })
  return pool
}

export function removeLocalMappool(editionId: string, mappoolId: string) {
  return updateLocalBundle(editionId, (b) => ({
    ...b,
    mappools: b.mappools.filter((m) => m.id !== mappoolId),
  }))
}

function omitNullish<T extends Record<string, unknown>>(row: T): T {
  const next = { ...row }
  for (const key of Object.keys(next)) {
    if (next[key] == null) delete next[key]
  }
  return next
}

export function upsertLocalBeatmap(
  editionId: string,
  mappoolId: string,
  input: Partial<LocalBeatmap> & { slot: string },
): LocalBeatmap {
  const id = input.id ?? newLocalId()
  const beatmap = omitNullish({
    id,
    slot: input.slot.trim(),
    osuBeatmapId: input.osuBeatmapId,
    beatmapSetId: input.beatmapSetId,
    mod: input.mod,
    title: input.title,
    artist: input.artist,
    version: input.version,
    mapper: input.mapper,
    sr: input.sr,
    bpm: input.bpm,
    length: input.length,
    cs: input.cs,
    ar: input.ar,
    od: input.od,
    hp: input.hp,
    maxCombo: input.maxCombo,
    coverUrl: input.coverUrl,
    songUrl: input.songUrl,
    unbannable: input.unbannable,
    unprotectable: input.unprotectable,
    tiebreaker: input.tiebreaker,
  }) as LocalBeatmap
  updateLocalBundle(editionId, (b) => ({
    ...b,
    mappools: b.mappools.map((pool) => {
      const without = pool.beatmaps.filter((bm) => bm.id !== id)
      if (pool.id !== mappoolId) return { ...pool, beatmaps: without }
      return { ...pool, beatmaps: [...without, beatmap] }
    }),
  }))
  return beatmap
}

export function updateLocalMatch(
  editionId: string,
  matchId: string,
  input: {
    name: string
    format: LocalMatchFormat
    homeTeamId?: string | null
    awayTeamId?: string | null
    teamIds?: string[]
    mappoolId: string
  },
) {
  return updateLocalBundle(editionId, (b) => {
    const match = b.matches.find((row) => row.id === matchId)
    const lobby = b.lobbies.find((row) => row.matchId === matchId)
    if (!match) return b

    const prevRules = match.rules
    const draft = prevRules?.draft ?? {
      bansPerTeam: 2,
      protectsPerTeam: 1,
      bestOf: 5,
      firstTo: 3,
      firstPick: "roll" as const,
    }
    const rules: LocalMatchRules = {
      format: input.format,
      draft,
      ...(prevRules?.teamSize != null ? { teamSize: prevRules.teamSize } : {}),
    }
    const name = input.name.trim() || match.name
    const homeTeamId =
      input.format === "team_match" ? (input.homeTeamId ?? null) : null
    const awayTeamId =
      input.format === "team_match" ? (input.awayTeamId ?? null) : null
    const teamIds =
      input.format === "team_match"
        ? []
        : (input.teamIds ?? b.teams.map((team) => team.id))

    const sidesChanged =
      match.homeTeamId !== homeTeamId ||
      match.awayTeamId !== awayTeamId ||
      match.format !== input.format ||
      match.mappoolId !== input.mappoolId

    match.name = name
    match.format = input.format
    match.homeTeamId = homeTeamId
    match.awayTeamId = awayTeamId
    match.mappoolId = input.mappoolId
    match.rules = rules
    match.updatedAt = nowIso()

    if (lobby) {
      lobby.name = name
      lobby.redTeamId = homeTeamId
      lobby.blueTeamId = awayTeamId
      lobby.teamIds = teamIds
      lobby.mappoolId = input.mappoolId
      lobby.settings = { ...lobby.settings, match_rules: rules, format: input.format }
      if (sidesChanged) lobby.draft = undefined
    }

    return b
  })
}

export function removeLocalBeatmap(editionId: string, mappoolId: string, beatmapId: string) {
  return updateLocalBundle(editionId, (b) => ({
    ...b,
    mappools: b.mappools.map((pool) =>
      pool.id !== mappoolId
        ? pool
        : { ...pool, beatmaps: pool.beatmaps.filter((bm) => bm.id !== beatmapId) },
    ),
  }))
}

export function updateLocalEditionRules(editionId: string, draft: Partial<LocalDraftRules>) {
  return updateLocalBundle(editionId, (b) => {
    b.edition.matchRules = {
      ...b.edition.matchRules,
      draft: { ...b.edition.matchRules.draft, ...draft },
    }
    b.edition.updatedAt = nowIso()
    return b
  })
}
