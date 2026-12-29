"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import { IconX } from "@tabler/icons-react"
import Link from "next/link"
import { useState, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { IconAction } from "@/components/icon-action"
import { MatchReadinessBadges } from "@/components/match-readiness-badges"
import { OsuUserChip } from "@/components/osu-user-chip"
import { RowMenu, type RowAction } from "@/components/list-row"
import { StatusChip } from "@/components/status-chip"
import { useNotify } from "@/components/notify/toast"
import {
  assignLobbyRole,
  clearLobbyRole,
  joinLobbyRole,
  leaveLobbyRole,
} from "@/features/competition/api"
import { holdsLobbyRole, type LobbyRoleAccess } from "@/features/competition/lobby-roles"
import { lobbyStaffIds, type LobbyStaffRole } from "@/features/competition/node-utils"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { MatchMetaChips } from "@/features/site/match-meta-chips"
import { PortalTeamMark } from "@/features/site/portal-team-mark"
import type { MatchDeadlineTimers } from '@osutourney/contracts/match-meta';
import type { matchDisplayMeta } from "@/features/site/portal-data"
import "@/features/site/portal-cards.css"

const STAFF_CAP = { referee: 1, streamer: 1, caster: 2 } as const

export type MatchStaffPerson = {
  name: string
  avatarUrl: string | null
  osuId: string | null
  osuUsername: string | null
  osuAvatarUrl: string | null
  discordId: string | null
  discordUsername: string | null
  discordAvatarUrl: string | null
  roles: string[]
  permissions: string[]
}

type Row = Record<string, unknown>
type DisplayMeta = ReturnType<typeof matchDisplayMeta>

export function MatchStaffCard({
  match,
  lobby,
  homeLabel,
  awayLabel,
  homeLogo,
  awayLogo,
  homeCountry,
  awayCountry,
  homeId,
  awayId,
  roundLabel,
  whenLabel,
  scoreLabel,
  sheetHref,
  menuActions,
  timers,
  displayMeta,
  scheduledAt,
  staffByUserId,
  onStaffChanged,
  access,
}: {
  access: LobbyRoleAccess
  match: Row
  lobby: Row | undefined
  homeLabel: string
  awayLabel: string
  homeLogo?: string | null
  awayLogo?: string | null
  homeCountry?: string | null
  awayCountry?: string | null
  homeId: string | null
  awayId: string | null
  roundLabel: string
  whenLabel: ReactNode
  scoreLabel?: string | null
  sheetHref: string | null
  menuActions: RowAction[]
  timers?: MatchDeadlineTimers
  displayMeta: DisplayMeta
  scheduledAt: string | null
  staffByUserId: Map<string, MatchStaffPerson>
  onStaffChanged: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const { user } = useAuth()
  const [busy, setBusy] = useState("")
  const lobbyId = lobby ? String(lobby.id ?? "") : ""
  const mpLink = lobby ? String(lobby.externalId ?? lobby.external_id ?? "") || null : null

  const refs = lobby ? lobbyStaffIds(lobby, "referee") : []
  const streams = lobby ? lobbyStaffIds(lobby, "streamer") : []
  const casters = lobby ? lobbyStaffIds(lobby, "caster") : []

  function roleLabel(role: LobbyStaffRole) {
    return t(`dashboard:lobby.roleName.${role}`)
  }

  async function assign(role: LobbyStaffRole, userId: string) {
    if (!lobbyId) {
      notify.error(t("dashboard:matches.forfeitNoLobby"))
      return
    }
    setBusy(`${role}:assign`)
    try {
      await assignLobbyRole(lobbyId, role, userId)
      notify.success(t("dashboard:lobby.roleAssigned", { role: roleLabel(role) }))
      onStaffChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy("")
    }
  }

  async function clear(role: LobbyStaffRole) {
    if (!lobbyId) return
    setBusy(`${role}:clear`)
    try {
      await clearLobbyRole(lobbyId, role)
      notify.success(t("dashboard:lobby.roleCleared", { role: roleLabel(role) }))
      onStaffChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy("")
    }
  }

  async function toggleMe(role: LobbyStaffRole) {
    if (!lobbyId || !user?.id) {
      notify.error(t("dashboard:competitionFlow.loginRequired"))
      return
    }
    const ids = lobbyStaffIds(lobby!, role)
    const joined = ids.includes(String(user.id))
    setBusy(`${role}:me`)
    try {
      if (joined) await leaveLobbyRole(lobbyId, role, user.id)
      else await joinLobbyRole(lobbyId, role, user.id)
      notify.success(
        joined
          ? t("dashboard:lobby.roleCleared", { role: roleLabel(role) })
          : t("dashboard:lobby.roleAssigned", { role: roleLabel(role) }),
      )
      onStaffChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy("")
    }
  }

  const slot = (role: LobbyStaffRole, ids: string[]) => (
    <StaffSlot
      label={roleLabel(role)}
      ids={ids}
      max={STAFF_CAP[role]}
      staffByUserId={staffByUserId}
      options={[...staffByUserId]
        .filter(([id, person]) => !ids.includes(id) && holdsLobbyRole(person, role))
        .map(([id, person]) => ({ value: id, label: person.name }))}
      disabled={!lobbyId || Boolean(busy)}
      canClaim={access.claim[role]}
      canAssign={access.assign}
      joined={Boolean(user?.id && ids.includes(String(user.id)))}
      onToggleMe={() => void toggleMe(role)}
      onClear={() => void clear(role)}
      onAssign={(id) => void assign(role, id)}
    />
  )

  return (
    <article className="match-staff-card match-staff-card--row">
      <header className="match-staff-card__header">
        <div className="match-staff-card__meta">
          <span className="match-staff-card__meta-item">
            <strong>{roundLabel}</strong>
            <span aria-hidden>·</span>
            {whenLabel}
          </span>
          <MatchMetaChips meta={displayMeta} />
          <StatusChip kind="match" status={String(match.status ?? "")} />
          <MatchReadinessBadges
            input={{
              status: String(match.status ?? ""),
              scheduledAt,
              homeTeamId: homeId,
              awayTeamId: awayId,
              refereeIds: refs,
              mpLink,
              vodUrl: displayMeta.vodUrl,
              hidden: displayMeta.hidden,
              timers,
            }}
          />
        </div>
        <Toolbar className="match-staff-card__actions">
          {sheetHref ? (
            <Button size="sm" render={<Link href={sheetHref} />}>
              {t("dashboard:common.open")}
            </Button>
          ) : null}
          <RowMenu actions={menuActions} />
        </Toolbar>
      </header>

      <div className="match-staff-card__body">
        <div className="match-staff-card__sides portal-match-row__sides">
          <div className="portal-match-row__side">
            <span className="portal-match-row__side-tag">{t("edition.sideRed")}</span>
            <PortalTeamMark name={homeLabel} logo={homeLogo} country={homeCountry} muted={!homeId} />
          </div>
          <span className="portal-match-row__score" aria-label={scoreLabel ?? "vs"}>
            {scoreLabel ? scoreLabel : <span className="portal-match-row__sep">vs</span>}
          </span>
          <div className="portal-match-row__side portal-match-row__side--away">
            <span className="portal-match-row__side-tag">{t("edition.sideBlue")}</span>
            <PortalTeamMark name={awayLabel} logo={awayLogo} country={awayCountry} muted={!awayId} />
          </div>
        </div>
        <div className="match-staff-card__grid">
          {slot("referee", refs)}
          {slot("streamer", streams)}
          {slot("caster", casters)}
        </div>
      </div>
    </article>
  )
}

function StaffSlot({
  label,
  ids,
  max,
  staffByUserId,
  options,
  disabled,
  canClaim,
  canAssign,
  joined,
  onToggleMe,
  onClear,
  onAssign,
}: {
  label: string
  ids: string[]
  max: number
  staffByUserId: Map<string, MatchStaffPerson>
  /** Staff with this role who are not in it yet. */
  options: { value: string; label: string }[]
  disabled: boolean
  canClaim: boolean
  canAssign: boolean
  joined: boolean
  onToggleMe: () => void
  onClear: () => void
  onAssign: (userId: string) => void
}) {
  const { t } = useSiteI18n()
  const open = ids.length < max
  return (
    <div className="match-staff-card__slot">
      <div className="match-staff-card__slot-head">
        <Text muted className="match-staff-card__slot-label">
          {label}{max > 1 ? ` ${ids.length}/${max}` : ""}
        </Text>
        {canAssign && ids.length > 0 ? (
          <IconAction label={t("dashboard:common.clear")} disabled={disabled} onClick={onClear}>
            <IconX size={14} />
          </IconAction>
        ) : null}
      </div>
      <div className="match-staff-card__people">
        {ids.map((id) => {
          const person = staffByUserId.get(id)
          return (
            <OsuUserChip
              key={id}
              name={person?.name ?? id}
              osuId={person?.osuId}
              osuName={person?.osuUsername}
              osuAvatar={person?.osuAvatarUrl ?? person?.avatarUrl}
              discordId={person?.discordId}
              discordName={person?.discordUsername}
              discordIdentifier={person?.discordUsername}
              discordAvatar={person?.discordAvatarUrl ?? person?.avatarUrl}
            />
          )
        })}
        {joined ? (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onToggleMe}>
            {t("dashboard:matches.leaveRole")}
          </Button>
        ) : null}
        {!joined && canClaim && open ? (
          <Button size="sm" variant="outline" disabled={disabled} onClick={onToggleMe}>
            {t("dashboard:matches.claimRole")}
          </Button>
        ) : null}
        {ids.length === 0 && !canClaim && !canAssign ? <Text muted>—</Text> : null}
      </div>
      {canAssign && open && options.length > 0 ? (
        <EntitySelect
          size="sm"
          value={null}
          disabled={disabled}
          options={options}
          aria-label={`${t("dashboard:matches.assignOther")} ${label}`}
          placeholder={t("dashboard:matches.assignOther")}
          onValueChange={(id) => {
            if (id) onAssign(id)
          }}
        />
      ) : null}
    </div>
  )
}
