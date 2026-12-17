import { apiGet, apiSend } from "@/lib/api"

export async function searchDiscordGuilds(body: unknown, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiSend(`/discord/guilds/search${qs}`, "POST", body)
}

export async function getDiscordGuild(guildId: string) {
  return apiGet(`/discord/guilds/${guildId}`)
}

export async function listDiscordCategories(guildId: string, q = "") {
  const qs = q ? `?q=${encodeURIComponent(q)}` : ""
  return apiGet(`/discord/guilds/${guildId}/categories${qs}`)
}

export async function listDiscordChannels(guildId: string, q = "") {
  const qs = q ? `?q=${encodeURIComponent(q)}` : ""
  return apiGet(`/discord/guilds/${guildId}/channels${qs}`)
}

export async function listDiscordRoles(guildId: string, q = "") {
  const qs = q ? `?q=${encodeURIComponent(q)}` : ""
  return apiGet(`/discord/guilds/${guildId}/roles${qs}`)
}

export async function searchDiscordMembers(guildId: string, body: unknown) {
  return apiSend(`/discord/guilds/${guildId}/members/search`, "POST", body)
}

export async function getBotInvite(guildId?: string, returnTo?: string) {
  const qs = new URLSearchParams()
  if (guildId) qs.set("guildId", guildId)
  if (returnTo) qs.set("returnTo", returnTo)
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<{ url?: string }>(`/discord/bot/invite${suffix}`)
}
