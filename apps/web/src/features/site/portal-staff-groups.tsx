"use client"

import { Heading, Text } from "@osutourney/ui"
import { useMemo } from "react"
import { ListRow } from "@/components/list-row"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  idOf,
  playerAvatar,
  playerCountry,
  playerName,
  type PortalRow,
} from "./portal-data"
import { PortalAvatar } from "./portal-team-mark"
import "@/components/list-row.css"
import "./portal-cards.css"

/** Display order of staff roles (matches the StaffRole enum). */
const ROLE_ORDER = [
  "host",
  "co_host",
  "sponsor",
  "streamer",
  "caster",
  "referee",
  "screener",
  "playtester",
  "replayer",
  "mappooler",
  "mapper",
  "designer",
]

const NO_ROLE = "__none__"

function rolesOf(row: PortalRow): string[] {
  const raw = Array.isArray(row.roles) ? row.roles : row.roles ? [row.roles] : []
  const roles = raw
    .map((role) => String(role))
    .filter((role) => role && role !== "tryout_host")
  return roles.length > 0 ? roles : [NO_ROLE]
}

function humanizeRole(role: string) {
  const text = role.replaceAll("_", " ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Staff grouped by role: glass ListRow roster per role. */
export function PortalStaffGroups({ lng, staff }: { lng: string; staff: PortalRow[] }) {
  const { t } = useSiteI18n(lng)

  const groups = useMemo(() => {
    const map = new Map<string, PortalRow[]>()
    for (const member of staff) {
      for (const role of rolesOf(member)) {
        const list = map.get(role) ?? []
        list.push(member)
        map.set(role, list)
      }
    }
    const rank = (role: string) => {
      if (role === NO_ROLE) return ROLE_ORDER.length + 1
      const index = ROLE_ORDER.indexOf(role)
      return index === -1 ? ROLE_ORDER.length : index
    }
    return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
  }, [staff])

  const roleLabel = (role: string) => {
    if (role === NO_ROLE) return t("edition.staffRoleOther")
    const key = `edition.staffRoles.${role}`
    const label = t(key)
    return label === key ? humanizeRole(role) : label
  }

  return (
    <div className="portal-staff">
      {groups.map(([role, members]) => (
        <section key={role} className="portal-staff__group">
          <div className="portal-staff__group-title">
            <Heading level={3}>{roleLabel(role)}</Heading>
            <span className="portal-staff__count">{members.length}</span>
          </div>
          <div className="portal-staff__stack">
            {members.map((member, index) => {
              const name = playerName(member)
              const country = playerCountry(member)
              const otherRoles = rolesOf(member).filter((r) => r !== role && r !== NO_ROLE)
              return (
                <ListRow
                  key={`${idOf(member.id) || index}-${role}`}
                  variant="staff"
                  lead={<PortalAvatar name={name} src={playerAvatar(member)} />}
                  title={name}
                  caption={country ?? undefined}
                  meta={
                    otherRoles.length > 0 ? (
                      <span className="portal-person__roles">
                        {otherRoles.map((other) => (
                          <StatusChip
                            key={other}
                            kind="staff"
                            status={other}
                            label={roleLabel(other)}
                          />
                        ))}
                      </span>
                    ) : undefined
                  }
                />
              )
            })}
          </div>
        </section>
      ))}
      {groups.length === 0 ? <Text muted>{t("edition.staffEmpty")}</Text> : null}
    </div>
  )
}
