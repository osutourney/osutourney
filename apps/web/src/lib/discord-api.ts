import type { DiscordEntityView } from '@osutourney/contracts/read-views';
import { apiGet, apiSend } from "@/lib/api"

/** List endpoints answer with a page when asked for one. */
type Paged<T> = { items: T[] }

export async function searchDiscordGuilds(body: unknown, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiSend(`/discord/guilds/search${qs}`, "POST", body)
}

/** The server itself, as Discord describes it (needs access to it). */
export async function getDiscordGuild(guildId: string) {
  return apiGet<{ name?: string; icon?: string | null; approximate_member_count?: number }>(`/discord/guilds/${guildId}`)
}

export async function listDiscordCategories(guildId: string, q = "") {
  const qs = q ? `?q=${encodeURIComponent(q)}` : ""
  return apiGet<DiscordEntityView[] | Paged<DiscordEntityView>>(`/discord/guilds/${guildId}/categories${qs}`)
}

/** Forums are left out unless asked for: nothing can be posted in one as in a text channel. */
export async function listDiscordChannels(guildId: string, q = "", options: { forums?: boolean } = {}) {
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(options.forums ? { forums: "1" } : {}) }).toString()
  const qs = params ? `?${params}` : ""
  return apiGet<DiscordEntityView[] | Paged<DiscordEntityView>>(`/discord/guilds/${guildId}/channels${qs}`)
}

export async function listDiscordRoles(guildId: string, q = "") {
  const qs = q ? `?q=${encodeURIComponent(q)}` : ""
  return apiGet<DiscordEntityView[] | Paged<DiscordEntityView>>(`/discord/guilds/${guildId}/roles${qs}`)
}

export async function getBotInvite(guildId?: string, returnTo?: string) {
  const qs = new URLSearchParams()
  if (guildId) qs.set("guildId", guildId)
  if (returnTo) qs.set("returnTo", returnTo)
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<{ url?: string }>(`/discord/bot/invite${suffix}`)
}
