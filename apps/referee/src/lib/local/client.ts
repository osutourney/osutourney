import {
  applyDraftAction,
  applyPlayResult,
  applyRoll,
  applyRollChoice,
  createMatchDraft,
  skipActiveDraftStep,
  undoLastDraftAction,
  type DraftSide,
  type MatchDraft,
  type RollChoice,
} from "@osutourney/contracts"
import type { Socket } from "socket.io-client"
import type {
  DraftActionType,
  RefereeRemoteClient,
  RemoteLobby,
  RemoteMappool,
  RemoteMatch,
  RemotePlayer,
  RemoteRound,
  RemoteTeam,
  StaffEdition,
} from "../remote-api"
import {
  bundleToStaffEdition,
  locksFromMappool,
  matchToRemoteRound,
  toRemoteLobby,
  toRemoteMappool,
  toRemoteMatch,
  toRemotePlayer,
  toRemoteTeam,
} from "./mappers"
import {
  newLocalId,
  nowIso,
  type LocalEditionBundle,
  type LocalLobby,
  type LocalMatch,
  type LocalMatchFormat,
  type LocalMatchRules,
} from "./schema"
import { getLocalBundle, listLocalBundles, updateLocalBundle } from "./store"

function notSupported(method: string): never {
  throw new Error(`Local referee client does not support ${method}`)
}

function noopSocket(): Socket {
  return {
    on() {
      return this
    },
    onAny() {
      return this
    },
    connect() {
      return this
    },
    disconnect() {
      return this
    },
    removeAllListeners() {
      return this
    },
  } as unknown as Socket
}

function findBundleByLobby(lobbyId: string): {
  bundle: LocalEditionBundle
  lobby: LocalLobby
} {
  for (const bundle of listLocalBundles()) {
    const lobby = bundle.lobbies.find((l) => l.id === lobbyId)
    if (lobby) return { bundle, lobby }
  }
  throw new Error("Local lobby not found")
}

function findBundleByMatch(matchId: string): {
  bundle: LocalEditionBundle
  match: LocalMatch
} {
  for (const bundle of listLocalBundles()) {
    const match = bundle.matches.find((m) => m.id === matchId)
    if (match) return { bundle, match }
  }
  throw new Error("Local match not found")
}

function findBundleByEdition(editionId: string): LocalEditionBundle {
  const bundle = getLocalBundle(editionId)
  if (!bundle) throw new Error("Local edition not found")
  return bundle
}

function asDraft(value: unknown): MatchDraft | undefined {
  if (!value || typeof value !== "object") return undefined
  return value as MatchDraft
}

function persistLobbyDraft(
  editionId: string,
  lobbyId: string,
  draft: MatchDraft,
  matchPatch?: Partial<LocalMatch>,
): MatchDraft {
  updateLocalBundle(editionId, (bundle) => {
    const lobby = bundle.lobbies.find((l) => l.id === lobbyId)
    if (!lobby) throw new Error("Local lobby not found")
    lobby.draft = draft
    const match = bundle.matches.find((m) => m.id === lobby.matchId)
    if (match) {
      match.result = { ...(match.result ?? {}), draft }
      match.updatedAt = nowIso()
      if (matchPatch) Object.assign(match, matchPatch)
    }
    return bundle
  })
  return draft
}

function draftResponse(draft: MatchDraft | undefined) {
  return { draft: draft ?? null }
}

export function isLocalEditionId(editionId: string): boolean {
  return getLocalBundle(editionId) != null
}

export function isLocalLobbyId(lobbyId: string): boolean {
  return listLocalBundles().some((b) => b.lobbies.some((l) => l.id === lobbyId))
}

export type CreateLocalMatchInput = {
  editionId: string
  name: string
  format: LocalMatchFormat
  rules?: LocalMatchRules
  homeTeamId?: string | null
  awayTeamId?: string | null
  teamIds?: string[]
  mappoolId: string
}

/** Create match + lobby in the local store and return remote-shaped rows. */
export function createLocalMatch(input: CreateLocalMatchInput): {
  match: RemoteMatch
  lobby: RemoteLobby
  edition: StaffEdition
} {
  const matchId = newLocalId()
  const lobbyId = newLocalId()
  const now = nowIso()
  const rules: LocalMatchRules = {
    format: input.format,
    draft: input.rules?.draft ?? {
      bansPerTeam: 2,
      protectsPerTeam: 1,
      bestOf: 5,
      firstTo: 3,
      firstPick: "roll",
    },
    ...(input.rules?.teamSize != null ? { teamSize: input.rules.teamSize } : {}),
  }

  const bundle = updateLocalBundle(input.editionId, (b) => {
    const match: LocalMatch = {
      id: matchId,
      name: input.name.trim() || "Match",
      format: input.format,
      status: "open",
      homeTeamId: input.homeTeamId ?? null,
      awayTeamId: input.awayTeamId ?? null,
      mappoolId: input.mappoolId,
      rules,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    }
    const lobby: LocalLobby = {
      id: lobbyId,
      matchId,
      name: match.name,
      status: "open",
      externalId: null,
      redTeamId: input.homeTeamId ?? null,
      blueTeamId: input.awayTeamId ?? null,
      teamIds: input.teamIds ?? [],
      mappoolId: input.mappoolId,
      settings: { match_rules: rules, format: input.format },
      draft: undefined,
      closedAt: null,
    }
    b.matches.push(match)
    b.lobbies.push(lobby)
    return b
  })

  const match = bundle.matches.find((m) => m.id === matchId)!
  const lobby = bundle.lobbies.find((l) => l.id === lobbyId)!
  return {
    match: toRemoteMatch(match, lobby),
    lobby: toRemoteLobby(lobby, bundle.edition.id, match),
    edition: bundleToStaffEdition(bundle),
  }
}

export function createLocalRefereeClient(): RefereeRemoteClient {
  return {
    api: {
      baseUrl: "local://referee",
      request: async () => notSupported("api.request"),
      get: async () => notSupported("api.get"),
      post: async () => notSupported("api.post"),
      put: async () => notSupported("api.put"),
      patch: async () => notSupported("api.patch"),
      delete: async () => notSupported("api.delete"),
    } as unknown as RefereeRemoteClient["api"],
    auth: {
      me: async () => notSupported("auth.me"),
      osuLoginUrl: () => notSupported("auth.osuLoginUrl"),
      logout: async () => notSupported("auth.logout"),
    } as unknown as RefereeRemoteClient["auth"],
    desktopExchange: async () => notSupported("desktopExchange"),
    desktopRefresh: async () => notSupported("desktopRefresh"),
    listMyTournaments: async () => ({ items: [] }),
    listMyEditions: async () => ({ items: [] }),
    listEditions: async () => listLocalBundles().map(bundleToStaffEdition),
    getEdition: async (editionId) => bundleToStaffEdition(findBundleByEdition(editionId)),
    listDivisions: async () => [],
    listRounds: async (editionId) => {
      const bundle = findBundleByEdition(editionId)
      return bundle.matches.map(matchToRemoteRound) as RemoteRound[]
    },
    listLobbies: async (editionId) => {
      const bundle = findBundleByEdition(editionId)
      return {
        items: bundle.lobbies.map((lobby) => {
          const match = bundle.matches.find((m) => m.id === lobby.matchId)
          return toRemoteLobby(lobby, editionId, match)
        }),
      }
    },
    getLobby: async (lobbyId) => {
      const { bundle, lobby } = findBundleByLobby(lobbyId)
      const match = bundle.matches.find((m) => m.id === lobby.matchId)
      return toRemoteLobby(lobby, bundle.edition.id, match)
    },
    patchLobby: async (lobbyId, body) => {
      const { bundle } = findBundleByLobby(lobbyId)
      const next = updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (!lobby) throw new Error("Local lobby not found")
        const externalId = body.externalId !== undefined ? body.externalId : body.external_id
        if (externalId !== undefined) {
          lobby.externalId = externalId == null ? null : String(externalId)
        }
        if (body.name != null) lobby.name = String(body.name)
        if (body.settings && typeof body.settings === "object") {
          lobby.settings = { ...lobby.settings, ...(body.settings as Record<string, unknown>) }
        }
        return b
      })
      const lobby = next.lobbies.find((l) => l.id === lobbyId)!
      const match = next.matches.find((m) => m.id === lobby.matchId)
      return toRemoteLobby(lobby, next.edition.id, match)
    },
    addLobbyTeam: async (lobbyId, teamId) => {
      const { bundle } = findBundleByLobby(lobbyId)
      const next = updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (!lobby) throw new Error("Local lobby not found")
        if (!lobby.teamIds.includes(teamId)) lobby.teamIds = [...lobby.teamIds, teamId]
        return b
      })
      const lobby = next.lobbies.find((l) => l.id === lobbyId)!
      const match = next.matches.find((m) => m.id === lobby.matchId)
      return toRemoteLobby(lobby, next.edition.id, match)
    },
    removeLobbyTeam: async (lobbyId, teamId) => {
      const { bundle } = findBundleByLobby(lobbyId)
      const next = updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (!lobby) throw new Error("Local lobby not found")
        lobby.teamIds = lobby.teamIds.filter((id) => id !== teamId)
        return b
      })
      const lobby = next.lobbies.find((l) => l.id === lobbyId)!
      const match = next.matches.find((m) => m.id === lobby.matchId)
      return toRemoteLobby(lobby, next.edition.id, match)
    },
    listMatches: async (editionId) => {
      const bundle = findBundleByEdition(editionId)
      return {
        items: bundle.matches.map((match) => {
          const lobby = bundle.lobbies.find((l) => l.matchId === match.id)
          return toRemoteMatch(match, lobby)
        }),
      }
    },
    getMatch: async (matchId) => {
      const { bundle, match } = findBundleByMatch(matchId)
      const lobby = bundle.lobbies.find((l) => l.matchId === match.id)
      return toRemoteMatch(match, lobby)
    },
    getMatchByLobby: async (lobbyId) => {
      const { bundle, lobby } = findBundleByLobby(lobbyId)
      const match = bundle.matches.find((m) => m.id === lobby.matchId)
      return match ? toRemoteMatch(match, lobby) : null
    },
    listMatchScores: async () => [],
    listTeams: async (editionId) =>
      findBundleByEdition(editionId).teams.map(toRemoteTeam) as RemoteTeam[],
    listPlayers: async (editionId) =>
      findBundleByEdition(editionId).players.map(toRemotePlayer) as RemotePlayer[],
    listMappools: async (editionId) =>
      findBundleByEdition(editionId).mappools.map(toRemoteMappool) as RemoteMappool[],
    getMappool: async (mappoolId) => {
      for (const bundle of listLocalBundles()) {
        const pool = bundle.mappools.find((m) => m.id === mappoolId)
        if (pool) return toRemoteMappool(pool)
      }
      throw new Error("Local mappool not found")
    },
    lookupOsuBeatmap: async () => notSupported("lookupOsuBeatmap"),
    getLobbyDraft: async (lobbyId) => {
      const { lobby } = findBundleByLobby(lobbyId)
      return draftResponse(asDraft(lobby.draft))
    },
    draftAction: async (lobbyId, action: DraftActionType, body = {}) => {
      const { bundle, lobby } = findBundleByLobby(lobbyId)
      const editionId = bundle.edition.id
      const match = bundle.matches.find((m) => m.id === lobby.matchId)
      const poolId = lobby.mappoolId ?? match?.mappoolId ?? undefined
      const pool = poolId ? bundle.mappools.find((m) => m.id === poolId) : undefined

      if (action === "start") {
        const rules = (body.rules as Record<string, unknown> | undefined) ?? match?.rules?.draft ?? {}
        const draft = createMatchDraft({
          mode: (body.mode as "manual" | "auto") ?? "manual",
          mappool_id: (body.mappool_id as string | number | undefined) ?? poolId,
          rules: rules as Parameters<typeof createMatchDraft>[0]["rules"],
          locks: (body.locks as ReturnType<typeof locksFromMappool> | undefined) ?? locksFromMappool(pool),
        })
        return draftResponse(persistLobbyDraft(editionId, lobbyId, draft))
      }

      const current = asDraft(lobby.draft)
      if (!current) throw new Error("Draft not started")

      let next: MatchDraft
      if (action === "roll") {
        next = applyRoll(current, Number(body.red), Number(body.blue))
      } else if (action === "choice") {
        next = applyRollChoice(current, body.choice as RollChoice)
      } else if (action === "protect" || action === "ban" || action === "pick") {
        next = applyDraftAction(current, {
          type: action,
          side: body.side as DraftSide,
          beatmap_id: Number(body.beatmap_id),
          slot: typeof body.slot === "string" ? body.slot : undefined,
        })
      } else if (action === "play") {
        next = applyPlayResult(current, body.winner as DraftSide)
      } else if (action === "undo") {
        next = undoLastDraftAction(current)
      } else if (action === "skip") {
        next = skipActiveDraftStep(current)
      } else {
        throw new Error(`Unknown draft action: ${action}`)
      }
      return draftResponse(persistLobbyDraft(editionId, lobbyId, next))
    },
    patchDraftScore: async (lobbyId, body) => {
      const { bundle, lobby } = findBundleByLobby(lobbyId)
      const current = asDraft(lobby.draft)
      if (!current) throw new Error("Draft not started")
      const next: MatchDraft = {
        ...current,
        score: { red: body.red, blue: body.blue },
      }
      return draftResponse(persistLobbyDraft(bundle.edition.id, lobbyId, next))
    },
    patchDraftSides: async (lobbyId, body) => {
      const { bundle } = findBundleByLobby(lobbyId)
      updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (!lobby) throw new Error("Local lobby not found")
        lobby.redTeamId = body.red_team_id
        lobby.blueTeamId = body.blue_team_id
        const match = b.matches.find((m) => m.id === lobby.matchId)
        if (match) {
          match.homeTeamId = body.red_team_id
          match.awayTeamId = body.blue_team_id
          match.updatedAt = nowIso()
        }
        return b
      })
      return { ok: true }
    },
    joinLobbyRole: async (lobbyId, role, userId) => {
      if (role !== "referee") return { ok: true }
      const { bundle } = findBundleByLobby(lobbyId)
      updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (lobby) lobby.refereeUserId = userId
        return b
      })
      return { ok: true }
    },
    leaveLobbyRole: async (lobbyId, role) => {
      if (role !== "referee") return { ok: true }
      const { bundle } = findBundleByLobby(lobbyId)
      updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (lobby) lobby.refereeUserId = null
        return b
      })
      return { ok: true }
    },
    importOsuScores: async () => ({ ok: false }),
    upsertMatchScore: async () => ({}),
    upsertPlayerScore: async () => ({}),
    upsertTeamScore: async () => ({}),
    lockLobbyScores: async () => ({ ok: true }),
    unlockLobbyScores: async () => ({ ok: true }),
    closeLobby: async (lobbyId) => {
      const { bundle } = findBundleByLobby(lobbyId)
      const closedAt = nowIso()
      updateLocalBundle(bundle.edition.id, (b) => {
        const lobby = b.lobbies.find((l) => l.id === lobbyId)
        if (!lobby) throw new Error("Local lobby not found")
        lobby.status = "closed"
        lobby.closedAt = closedAt
        const match = b.matches.find((m) => m.id === lobby.matchId)
        if (match) {
          match.status = "closed"
          match.closedAt = closedAt
          match.updatedAt = closedAt
          if (lobby.draft) {
            match.result = { ...(match.result ?? {}), draft: lobby.draft }
          }
        }
        return b
      })
      return { ok: true }
    },
    forfeitLobby: async (lobbyId, body) => {
      const { bundle, lobby } = findBundleByLobby(lobbyId)
      const closedAt = nowIso()
      updateLocalBundle(bundle.edition.id, (b) => {
        const row = b.lobbies.find((l) => l.id === lobbyId)
        if (!row) throw new Error("Local lobby not found")
        row.status = "forfeit"
        row.closedAt = closedAt
        const match = b.matches.find((m) => m.id === row.matchId)
        if (match) {
          match.status = "forfeit"
          match.closedAt = closedAt
          match.updatedAt = closedAt
          match.result = {
            ...(match.result ?? {}),
            forfeit: body,
            draft: lobby.draft,
          }
        }
        return b
      })
      return { ok: true }
    },
    listStaff: async () => [],
    connectRealtime: () => noopSocket(),
    subscribeLobbyRoom: async () => ({ ok: true }),
    unsubscribeLobbyRoom: async () => ({ ok: true }),
  }
}
