import type { SeasonSkinPreference } from '@osutourney/contracts/seasonal-skin';
import { createCoalescer } from "@osutourney/coalesce"
import type { ApiClient } from "./client"
import { ApiError } from "./errors"

export type AuthUser = {
  /** Bigint PK; JSON may be number — AuthProvider normalizes to string. */
  id: string
  discordId: string | null
  osuId: string | null
  username: string
  avatarUrl: string | null
  /** Provider-specific display; from `/auth/me` projection. */
  discordUsername?: string | null
  discordAvatarUrl?: string | null
  osuUsername?: string | null
  osuAvatarUrl?: string | null
  /** ISO country code from the linked osu! profile (populated on link/re-link). */
  osuCountryCode?: string | null
  countryCode?: string | null
  timezone?: string | null
  profile: unknown
  disabled: boolean
}

export type LinkProvider = "osu" | "discord"

export type UserPreferencesPatch = {
  theme?: "light" | "dark" | "system"
  timezone?: string
  seasonSkin?: SeasonSkinPreference
  seasonHemisphere?: "north" | "south"
}

export type ApiKeyAccessMode = "read" | "write"

export type ApiKeyRow = {
  id: string
  user_id: string | null
  name: string
  guild_id: string | null
  access_mode: ApiKeyAccessMode
  /** `null` / omitted means every tournament in the guild. */
  tournament_ids: number[] | null
  scopes: unknown
  lastUsedAt: string | null
  expiresAt: string | null
  revoked: boolean
  createdAt: string
}

export type CreateApiKeyInput = {
  name: string
  guild_id: string
  access_mode?: ApiKeyAccessMode
  tournament_ids?: "all" | number[]
}

const coalesceRefresh = createCoalescer<void>()

/**
 * The refresh token changes on every use, so two tabs renewing at the same time would sign each
 * other out: one tab at a time where the browser has locks. The next one sends the new cookie.
 */
async function withRefreshLock(run: () => Promise<void>): Promise<void> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks
  if (!locks) return run()
  await locks.request("ot-session-refresh", run)
}

export async function refreshSession(client: ApiClient): Promise<void> {
  return coalesceRefresh("session-refresh", () => withRefreshLock(async () => {
    await client.post<{ success: true }>("/auth/discord/refresh", {})
  }))
}

/** The API saw no session cookie at all: renewing it cannot work. */
function isNoSession(error: ApiError): boolean {
  const body = error.body
  return typeof body === "object" && body !== null && "code" in body && body.code === "NO_SESSION"
}

export function createAuthedRequest(client: ApiClient) {
  return async function requestWithRefresh<T>(
    path: string,
    options?: Parameters<ApiClient["request"]>[1],
  ): Promise<T> {
    try {
      return await client.request<T>(path, options)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      if (path.includes("/auth/discord/refresh") || isNoSession(error)) throw error
      await refreshSession(client)
      return client.request<T>(path, options)
    }
  }
}

function authUrl(client: ApiClient, path: string, returnTo?: string) {
  const url = new URL(path, client.baseUrl)
  if (returnTo) url.searchParams.set("returnTo", returnTo)
  return url.toString()
}

export function authApi(client: ApiClient) {
  const request = createAuthedRequest(client)
  return {
    me: () => request<AuthUser>("/auth/me"),
    logout: () => request<{ success: true }>("/auth/discord/logout", { method: "POST", body: {} }),
    refresh: () => refreshSession(client),
    /** Sign-in is osu!; Discord is only ever linked to a signed-in account. */
    osuLoginUrl: (returnTo?: string) => authUrl(client, "/auth/osu", returnTo),
    linkUrl: (provider: LinkProvider, returnTo?: string) => authUrl(client, `/auth/${provider}/link`, returnTo),
    devLogin: (discordId: string) =>
      request<AuthUser>("/auth/dev-login", { method: "POST", body: { discordId } }),
    listApiKeys: () => request<ApiKeyRow[]>("/auth/api-keys"),
    createApiKey: (input: CreateApiKeyInput) =>
      request<{ id: string; key: string }>("/auth/api-keys", {
        method: "POST",
        body: input,
      }),
    regenerateApiKey: (id: number) =>
      request<{ id: string; key: string }>(`/auth/api-keys/${id}/regenerate`, {
        method: "POST",
        body: {},
      }),
    updatePreferences: (patch: UserPreferencesPatch) =>
      request<AuthUser>("/auth/me/preferences", { method: "PATCH", body: patch }),
    revokeApiKey: (id: number) =>
      request<ApiKeyRow>(`/auth/api-keys/${id}`, { method: "DELETE" }),
  }
}
