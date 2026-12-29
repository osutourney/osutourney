"use client"

import type { StaffCapabilityName } from '@osutourney/contracts/staff-access';
import type { LobbyStaffRole } from "@/features/competition/node-utils"
import { useEditionCan } from "@/features/dashboard/use-edition-access"

const JOIN: Record<LobbyStaffRole, StaffCapabilityName> = {
  referee: "joinLobbyAsReferee",
  streamer: "joinLobbyAsStreamer",
  caster: "joinLobbyAsCaster",
}

export type LobbyRoleAccess = {
  /** Roles the signed-in user may take. */
  claim: Record<LobbyStaffRole, boolean>
  /** May put others in a role, or take them out. */
  assign: boolean
}

export function useLobbyRoleAccess(edition_id: string): LobbyRoleAccess {
  return {
    claim: {
      referee: useEditionCan(edition_id, [JOIN.referee]),
      streamer: useEditionCan(edition_id, [JOIN.streamer]),
      caster: useEditionCan(edition_id, [JOIN.caster]),
    },
    assign: useEditionCan(edition_id, ["modifyLobbies"]),
  }
}

/** Staff who can be assigned to a role; the API has the last word. */
export function holdsLobbyRole(
  staff: { roles: readonly string[]; permissions: readonly string[] },
  role: LobbyStaffRole,
): boolean {
  return staff.roles.some((held) => held === role || held === "host" || held === "co_host")
    || staff.permissions.some((granted) => granted === JOIN[role] || granted === "manageAll")
}
