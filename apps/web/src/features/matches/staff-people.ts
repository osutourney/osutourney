import type { StaffListItemView } from "@osutourney/contracts/entity-views";
import {
  rowUserAvatar,
  rowUserDiscordId,
  rowUserDisplayName,
} from "@/components/entity-row-fields"
import type { MatchStaffPerson } from "@/features/matches/match-staff-card"

/** Staff rows by user id, as the lobby staff lists and pickers show them. */
export function staffPeopleById(rows: StaffListItemView[]): Map<string, MatchStaffPerson> {
  const map = new Map<string, MatchStaffPerson>()
  for (const row of rows) {
    const uid = String(row.user_id)
    if (!uid) continue
    map.set(uid, {
      name: rowUserDisplayName(row),
      avatarUrl: rowUserAvatar(row),
      osuId: row.osuId,
      osuUsername: row.osuUsername,
      osuAvatarUrl: row.osuAvatarUrl,
      discordId: rowUserDiscordId(row),
      discordUsername: row.discordUsername,
      discordAvatarUrl: row.discordAvatarUrl,
      roles: row.active ? row.roles.map(String) : [],
      permissions: row.active ? row.permissions.map(String) : [],
    })
  }
  return map
}
