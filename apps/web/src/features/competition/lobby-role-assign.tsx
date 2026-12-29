"use client"

import { EntitySelect } from "@/components/entity-select"
import { holdsLobbyRole } from "@/features/competition/lobby-roles"
import type { LobbyStaffRole } from "@/features/competition/node-utils"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Picks who to put in a lobby role, among the staff who hold it. */
export function LobbyRoleAssign({
  role,
  label,
  staff,
  taken,
  onAssign,
}: {
  role: LobbyStaffRole
  label: string
  staff: { user_id: number; username: string; active: boolean; roles: unknown[]; permissions: unknown[] }[]
  taken: string[]
  onAssign: (userId: string) => void
}) {
  const { t } = useSiteI18n()
  const options = staff
    .filter((row) => row.active && !taken.includes(String(row.user_id)))
    .filter((row) => holdsLobbyRole(
      { roles: row.roles.map(String), permissions: row.permissions.map(String) }, role,
    ))
    .map((row) => ({ value: String(row.user_id), label: row.username }))
  const name = `${t("dashboard:matches.assignOther")} ${label}`
  return (
    <EntitySelect
      size="sm"
      value={null}
      options={options}
      disabled={!options.length}
      aria-label={name}
      placeholder={name}
      onValueChange={(userId) => {
        if (userId) onAssign(userId)
      }}
    />
  )
}
