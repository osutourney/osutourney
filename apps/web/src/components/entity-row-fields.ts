import { labelOf } from "@/components/resource-list"

export function pickRowString(
  row: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = row[key]
    if (value != null && String(value).trim()) return String(value).trim()
  }
  return null
}

export function rowUserDisplayName(row: Record<string, unknown>): string {
  return (
    pickRowString(row, [
      "username",
      "captainUsername",
      "captain_username",
      "user_osu_name",
      "userOsuName",
      "user_discord_name",
      "userDiscordName",
      "user_name",
      "userName",
    ]) ?? labelOf(row)
  )
}

export function rowUserAvatar(row: Record<string, unknown>): string | null {
  return pickRowString(row, [
    "avatarUrl",
    "avatar_url",
    "user_osu_avatar",
    "userOsuAvatar",
    "user_discord_avatar",
    "userDiscordAvatar",
    "user_avatar",
    "userAvatar",
    "discord_avatar",
    "discordAvatar",
    "osu_avatar",
    "osuAvatar",
    "avatar",
    "captainAvatarUrl",
    "captain_avatar_url",
  ])
}

export function rowUserOsuId(row: Record<string, unknown>): string | null {
  return pickRowString(row, ["user_osu_id", "userOsuId", "osu_id", "osuId"])
}

export function rowUserDiscordId(row: Record<string, unknown>): string | null {
  return pickRowString(row, [
    "user_discord_id",
    "userDiscordId",
    "discord_id",
    "discordId",
    "discord_identifier",
    "discordIdentifier",
  ])
}

export function rowTeamIcon(row: Record<string, unknown>): string | null {
  return pickRowString(row, ["icon", "logoUrl", "logo_url", "logo"])
}

export function rowUserCountry(row: Record<string, unknown>): string | null {
  const direct = pickRowString(row, [
    "countryCode",
    "country_code",
    "country",
    "countries",
  ])
  if (direct) return direct
  const countries = row.countries
  if (Array.isArray(countries) && countries.length > 0) {
    return String(countries[0])
  }
  return null
}

export function rowUserRank(row: Record<string, unknown>): string | null {
  const value = row.rank ?? row.averageRank ?? row.average_rank
  if (value == null || value === "") return null
  return String(value)
}