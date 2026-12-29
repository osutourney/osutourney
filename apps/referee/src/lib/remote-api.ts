import { parseEntityId, type LobbyView, type MatchScoreView, type MatchView, type RoundView } from "@osutourney/contracts"
import {
  ApiError,
  authApi,
  createApiClient,
  createAuthedRequest,
  createRealtimeClient,
  subscribeRoom,
  unsubscribeRoom,
  type ApiClient,
  type AuthUser,
} from "@osutourney/api-client"
import type { Socket } from "socket.io-client"

export const DEFAULT_API_URL =
  import.meta.env.VITE_API_URL ?? "https://api.osutourney.com"
const DEFAULT_WS_URL =
  import.meta.env.VITE_WS_URL ?? "https://ws.osutourney.com"

export type StaffTournament = {
  id: string | number
  name: string
  guild_id?: string | null
  logo_url?: string | null
  logoUrl?: string | null
  settings?: Record<string, unknown>
  editions?: StaffEdition[]
  [key: string]: unknown
}

export type StaffEdition = {
  id: string | number
  edition_id?: string | number
  name: string
  edition_name?: string
  tournament_id?: string | number
  tournamentName?: string
  tournament?: StaffTournament
  status?: string
  gamemode?: string | null
  team_size?: number | null
  teamSize?: number | null
  min_rank?: number | null
  max_rank?: number | null
  starts_at?: string | null
  ends_at?: string | null
  icon?: string | null
  cover?: string | null
  banner?: string | null
  is_staff?: boolean
  involvement?: string
  staff_roles?: string[]
  /** Viewer-resolved brand palette from `GET /dashboard/editions/:id`. */
  colors?: Record<string, unknown>
  settings?: Record<string, unknown>
  matchRules?: Record<string, unknown>
  [key: string]: unknown
}

type RemoteDivision = {
  id: string | number
  name: string
  [key: string]: unknown
}

/**
 * A published competition view as this app holds it. Field names come from the server contracts;
 * offline mode fills the same shapes from its local bundle, with text ids and fewer fields.
 */
type ClientView<View> = {
  [Key in keyof View]?: Key extends "id" | `${string}_id` ? string | number | null : View[Key]
} & { id: string | number }

export type RemoteRound = ClientView<RoundView> & { name: string }

export type RemoteTeam = {
  id: string | number
  name: string
  logo_url?: string | null
  captain_id?: string | number | null
  seed?: number | null
  [key: string]: unknown
}

export type RemotePlayer = {
  id: string | number
  user_id?: string | number
  team_id?: string | number | null
  username?: string
  osuUsername?: string | null
  osu_username?: string | null
  osuId?: string | number | null
  osu_id?: string | number | null
  discordId?: string | null
  discord_id?: string | null
  discordUsername?: string | null
  discord_username?: string | null
  country?: string | null
  rank?: number | null
  isReserve?: boolean
  user?: {
    id?: string | number
    username?: string
    osuId?: string | number | null
    osuUsername?: string | null
    discordId?: string | null
    discordUsername?: string | null
    avatarUrl?: string | null
  }
  [key: string]: unknown
}

export type RemoteBeatmap = {
  id: string | number
  osu_beatmap_id?: string | number
  osuBeatmapId?: string | number
  beatmap_id?: string | number
  beatmapId?: string | number
  slot?: string
  mod?: string
  title?: string | null
  artist?: string | null
  version?: string
  diffName?: string
  sr?: number
  bpm?: number
  length?: number
  [key: string]: unknown
}

export type RemoteMappool = {
  id: string | number
  name?: string
  round_id?: string | number | null
  beatmaps?: RemoteBeatmap[]
  [key: string]: unknown
}

export type RemoteMatch = ClientView<MatchView>

export type RemoteLobby = ClientView<LobbyView> & { name: string }

export type DraftActionType =
  | "start"
  | "roll"
  | "choice"
  | "protect"
  | "ban"
  | "pick"
  | "play"
  | "undo"
  | "skip"

/** Shape of `GET /mappools/osu/beatmaps/:id` (staff JWT). */
export type OsuBeatmapLookup = {
  id: number
  beatmapSetId?: number | null
  title?: string | null
  artist?: string | null
  difficulty?: string
  mapper?: string
  starRating?: number
  duration?: number
  bpm?: number
  circles?: number
  sliders?: number
  cs?: number
  hp?: number
  od?: number
  ar?: number
  maxCombo?: number
  coverUrl?: string
  songUrl?: string
  downloadLink?: string
  downloadDirectLink?: string
}

export type RefereeRemoteClient = {
  api: ApiClient
  auth: ReturnType<typeof authApi>
  desktopExchange: (code: string) => Promise<{ accessToken: string; refreshToken: string }>
  desktopRefresh: (refreshToken: string) => Promise<{ accessToken: string; refreshToken: string }>
  listMyTournaments: (params?: Record<string, string>) => Promise<unknown>
  listMyEditions: (params?: Record<string, string>) => Promise<unknown>
  listEditions: (tournamentId?: string) => Promise<StaffEdition[]>
  getEdition: (editionId: string) => Promise<StaffEdition>
  listDivisions: (editionId: string) => Promise<RemoteDivision[]>
  listRounds: (editionId: string) => Promise<RemoteRound[]>
  listLobbies: (editionId: string, params?: Record<string, string>) => Promise<unknown>
  getLobby: (lobbyId: string) => Promise<RemoteLobby>
  patchLobby: (lobbyId: string, body: Record<string, unknown>) => Promise<RemoteLobby>
  addLobbyTeam: (lobbyId: string, teamId: string) => Promise<RemoteLobby>
  removeLobbyTeam: (lobbyId: string, teamId: string) => Promise<RemoteLobby>
  listMatches: (editionId: string, params?: Record<string, string>) => Promise<unknown>
  getMatch: (matchId: string) => Promise<RemoteMatch>
  listMatchScores: (matchId: string) => Promise<ClientView<MatchScoreView>[]>
  /** `null` when the lobby has no match yet. */
  getMatchByLobby: (lobbyId: string) => Promise<RemoteMatch | null>
  listTeams: (editionId: string) => Promise<RemoteTeam[]>
  listPlayers: (editionId: string) => Promise<RemotePlayer[]>
  listMappools: (editionId: string) => Promise<RemoteMappool[]>
  getMappool: (mappoolId: string) => Promise<RemoteMappool>
  lookupOsuBeatmap: (osuBeatmapId: string) => Promise<OsuBeatmapLookup>
  getLobbyDraft: (lobbyId: string) => Promise<unknown>
  draftAction: (
    lobbyId: string,
    action: DraftActionType,
    body?: Record<string, unknown>,
  ) => Promise<unknown>
  patchDraftScore: (lobbyId: string, body: { red: number; blue: number }) => Promise<unknown>
  patchDraftSides: (
    lobbyId: string,
    body: { red_team_id: string; blue_team_id: string },
  ) => Promise<unknown>
  joinLobbyRole: (
    lobbyId: string,
    role: "referee" | "streamer" | "caster",
    userId: string,
  ) => Promise<unknown>
  leaveLobbyRole: (
    lobbyId: string,
    role: "referee" | "streamer" | "caster",
    userId: string,
  ) => Promise<unknown>
  importOsuScores: (lobbyId: string, body: { osuMatchId: string }) => Promise<unknown>
  upsertMatchScore: (body: Record<string, unknown>) => Promise<{ id?: string | number }>
  upsertPlayerScore: (body: Record<string, unknown>) => Promise<unknown>
  upsertTeamScore: (body: Record<string, unknown>) => Promise<unknown>
  lockLobbyScores: (lobbyId: string) => Promise<unknown>
  unlockLobbyScores: (lobbyId: string) => Promise<unknown>
  closeLobby: (lobbyId: string, advance?: boolean) => Promise<unknown>
  forfeitLobby: (
    lobbyId: string,
    body: { side?: "home" | "away"; winner_team_id?: string },
  ) => Promise<unknown>
  listStaff: (editionId: string) => Promise<Record<string, unknown>[]>
  connectRealtime: (token?: string) => Socket
  subscribeLobbyRoom: (socket: Socket, lobbyId: number) => Promise<{ ok: boolean }>
  unsubscribeLobbyRoom: (socket: Socket, lobbyId: number) => Promise<{ ok: boolean }>
}

const COMP = "/dashboard/competition"

/** The screens keep ids as text; the API contract takes numbers. */
function toId(ref: string | number): number {
  const id = parseEntityId(ref)
  if (!id) throw new Error("Invalid id")
  return id
}

export function createRefereeRemoteClient(options: {
  apiUrl?: string
  wsUrl?: string
  apiKey?: string
  /** Bearer session refresh (`/auth/desktop/refresh`); omit for cookie-based clients. */
  onDesktopRefresh?: () => Promise<string | null>
} = {}): RefereeRemoteClient {
  const headers: Record<string, string> = {}
  if (options.apiKey?.trim()) {
    headers["Authorization"] = `Bearer ${options.apiKey.trim()}`
  }

  const api = createApiClient({
    baseUrl: options.apiUrl ?? DEFAULT_API_URL,
    credentials: options.onDesktopRefresh ? "omit" : "include",
    headers,
  })
  const request: ReturnType<typeof createAuthedRequest> = options.onDesktopRefresh
    ? async function requestWithDesktopRefresh<T>(
        path: string,
        reqOptions?: Parameters<ApiClient["request"]>[1],
      ): Promise<T> {
        try {
          return await api.request<T>(path, reqOptions)
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error
          if (path.includes("/auth/desktop/")) throw error
          const freshToken = await options.onDesktopRefresh?.()
          if (!freshToken) throw error
          const nextHeaders = new Headers(reqOptions?.headers)
          nextHeaders.set("Authorization", `Bearer ${freshToken}`)
          return api.request<T>(path, { ...reqOptions, headers: nextHeaders })
        }
      }
    : createAuthedRequest(api)

  const baseAuth = authApi(api)
  const auth = options.onDesktopRefresh
    ? {
        ...baseAuth,
        me: () => request<AuthUser>("/auth/me"),
      }
    : baseAuth
  const wsUrl = options.wsUrl ?? DEFAULT_WS_URL

  return {
    api,
    auth,
    desktopExchange: (code) =>
      api.post<{ accessToken: string; refreshToken: string }>("/auth/desktop/exchange", { code }),
    desktopRefresh: (refreshToken) =>
      api.post<{ accessToken: string; refreshToken: string }>("/auth/desktop/refresh", {
        refreshToken,
      }),
    listMyTournaments: (params = {}) => {
      const qs = new URLSearchParams(params)
      const suffix = qs.toString() ? `?${qs}` : ""
      return request<unknown>(`/dashboard/my-tournaments${suffix}`)
    },
    listMyEditions: async (params = {}) => {
      const qs = new URLSearchParams({ involvement: "staff", ...params })
      return request<unknown>(`/dashboard/my-tournaments?${qs}`)
    },
    listEditions: (tournamentId) => {
      const qs = tournamentId ? `?tournamentId=${encodeURIComponent(tournamentId)}` : ""
      return request<StaffEdition[]>(`/dashboard/editions${qs}`)
    },
    getEdition: (editionId) =>
      request<StaffEdition>(
        `/dashboard/editions/${encodeURIComponent(editionId)}?includeDrafts=true`,
      ),
    listDivisions: (editionId) =>
      request<RemoteDivision[]>(
        `/dashboard/editions/${encodeURIComponent(editionId)}/divisions`,
      ),
    listRounds: (editionId) =>
      request<RemoteRound[]>(`${COMP}/rounds?editionId=${encodeURIComponent(editionId)}`),
    listLobbies: (editionId, params = {}) => {
      const qs = new URLSearchParams({ editionId, ...params })
      return request<unknown>(`${COMP}/lobbies?${qs}`)
    },
    getLobby: (lobbyId) => request<RemoteLobby>(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}`),
    patchLobby: (lobbyId, body) =>
      request<RemoteLobby>(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}`, {
        method: "PATCH",
        body,
      }),
    addLobbyTeam: (lobbyId, teamId) =>
      request<RemoteLobby>(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/teams`, {
        method: "POST",
        body: { team_id: toId(teamId) },
      }),
    removeLobbyTeam: (lobbyId, teamId) =>
      request<RemoteLobby>(
        `${COMP}/lobbies/${encodeURIComponent(lobbyId)}/teams/${encodeURIComponent(teamId)}`,
        { method: "DELETE" },
      ),
    listMatches: (editionId, params = {}) => {
      const qs = new URLSearchParams({ editionId, ...params })
      return request<unknown>(`${COMP}/matches?${qs}`)
    },
    getMatch: (matchId) => request<RemoteMatch>(`${COMP}/matches/${encodeURIComponent(matchId)}`),
    getMatchByLobby: async (lobbyId) =>
      (await request<RemoteMatch | undefined>(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/match`)) ?? null,
    listMatchScores: (matchId) =>
      request<ClientView<MatchScoreView>[]>(
        `${COMP}/matches/${encodeURIComponent(matchId)}/match-scores`,
      ),
    listTeams: (editionId) =>
      request<RemoteTeam[]>(`/dashboard/teams?edition_id=${encodeURIComponent(editionId)}`),
    listPlayers: async (editionId) => {
      const raw = await request<unknown>(
        `/dashboard/players?edition_id=${encodeURIComponent(editionId)}&limit=500`,
      )
      if (Array.isArray(raw)) return raw as RemotePlayer[]
      if (raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items)) {
        return (raw as { items: RemotePlayer[] }).items
      }
      return []
    },
    listMappools: (editionId) =>
      request<RemoteMappool[]>(`/mappools?edition_id=${encodeURIComponent(editionId)}`),
    getMappool: (mappoolId) =>
      request<RemoteMappool>(`/mappools/${encodeURIComponent(mappoolId)}`),
    lookupOsuBeatmap: (osuBeatmapId) =>
      request<OsuBeatmapLookup>(
        `/mappools/osu/beatmaps/${encodeURIComponent(osuBeatmapId)}`,
      ),
    getLobbyDraft: (lobbyId) =>
      request<unknown>(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/draft`),
    draftAction: (lobbyId, action, body = {}) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/draft/${action}`, {
        method: "POST",
        body,
      }),
    patchDraftScore: (lobbyId, body) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/draft/score`, {
        method: "PATCH",
        body,
      }),
    patchDraftSides: (lobbyId, body) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/draft/sides`, {
        method: "PATCH",
        body: { red_team_id: toId(body.red_team_id), blue_team_id: toId(body.blue_team_id) },
      }),
    joinLobbyRole: (lobbyId, role, userId) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/roles/${role}/join`, {
        method: "POST",
        body: { user_id: toId(userId) },
      }),
    leaveLobbyRole: (lobbyId, role, userId) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/roles/${role}/leave`, {
        method: "POST",
        body: { user_id: toId(userId) },
      }),
    importOsuScores: (lobbyId, body) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/import-osu-scores`, {
        method: "POST",
        body,
      }),
    upsertMatchScore: (body) =>
      request<{ id?: string | number }>(`${COMP}/match-scores`, {
        method: "POST",
        body,
      }),
    upsertPlayerScore: (body) =>
      request(`${COMP}/player-scores`, {
        method: "POST",
        body,
      }),
    upsertTeamScore: (body) =>
      request(`${COMP}/team-scores`, {
        method: "POST",
        body,
      }),
    lockLobbyScores: (lobbyId) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/lock-scores`, {
        method: "POST",
        body: {},
      }),
    unlockLobbyScores: (lobbyId) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/unlock-scores`, {
        method: "POST",
        body: {},
      }),
    closeLobby: (lobbyId, advance = true) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/close${advance ? "?advance=true" : ""}`, {
        method: "POST",
        body: {},
      }),
    forfeitLobby: (lobbyId, body) =>
      request(`${COMP}/lobbies/${encodeURIComponent(lobbyId)}/forfeit`, {
        method: "POST",
        body: { ...body, winner_team_id: body.winner_team_id ? toId(body.winner_team_id) : undefined },
      }),
    listStaff: (editionId) =>
      request<Record<string, unknown>[]>(
        `/dashboard/staff-members?edition_id=${encodeURIComponent(editionId)}`,
      ),
    connectRealtime: (token) => createRealtimeClient({ wsUrl, token }),
    subscribeLobbyRoom: (socket, lobbyId) => subscribeRoom(socket, { lobby_id: lobbyId }),
    unsubscribeLobbyRoom: (socket, lobbyId) => unsubscribeRoom(socket, { lobby_id: lobbyId }),
  }
}

/** osu! username only — never Discord / platform username for Bancho commands. */
export function playerOsuUsername(player: RemotePlayer): string {
  return String(
    player.osuUsername ?? player.osu_username ?? player.user?.osuUsername ?? "",
  ).trim()
}

export function playerDisplayName(player: RemotePlayer): string {
  return (
    playerOsuUsername(player) ||
    String(player.username ?? player.user?.username ?? `Player ${player.id}`)
  )
}

export function playerOsuId(player: RemotePlayer): string | null {
  const raw = player.osuId ?? player.osu_id ?? player.user?.osuId
  return raw == null ? null : String(raw)
}

function playerDiscordId(player: RemotePlayer): string | null {
  const raw =
    player.discordId ??
    player.discord_id ??
    player.user?.discordId ??
    null
  const value = raw == null ? "" : String(raw).trim()
  return value || null
}

/** Discord snowflake mention (`<@id>`) for clipboard pastes. */
export function playerDiscordMention(player: RemotePlayer): string | null {
  const id = playerDiscordId(player)
  return id ? `<@${id}>` : null
}

export function rosterDiscordMentions(players: RemotePlayer[]): string {
  return players
    .map((player) => playerDiscordMention(player))
    .filter((mention): mention is string => Boolean(mention))
    .join(" ")
}

export function beatmapOsuId(bm: RemoteBeatmap): string {
  return String(bm.osu_beatmap_id ?? bm.osuBeatmapId ?? bm.beatmap_id ?? bm.beatmapId ?? bm.id)
}

function asBeatmapMeta(bm: RemoteBeatmap): Record<string, unknown> {
  const meta = bm.metadata
  return meta && typeof meta === "object" && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : {}
}

/** Cover art from stored metadata, else osu! CDN via beatmapset id. */
export function beatmapCoverUrl(bm: RemoteBeatmap): string | null {
  const meta = asBeatmapMeta(bm)
  for (const value of [
    bm.coverUrl,
    bm.cover_url,
    bm.cover,
    meta.coverUrl,
    meta.cover_url,
    meta.cover,
  ]) {
    if (typeof value === "string" && /^https?:\/\//.test(value.trim())) return value.trim()
  }
  const setId =
    meta.beatmapSetId ??
    meta.beatmapset_id ??
    meta.setId ??
    meta.set_id ??
    bm.beatmapset_id ??
    bm.beatmapSetId ??
    bm.setId
  if (setId != null && String(setId).trim()) {
    return `https://assets.ppy.sh/beatmaps/${String(setId).trim()}/covers/card.jpg`
  }
  return null
}

export type { AuthUser }
