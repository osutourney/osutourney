"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import Link from "next/link"
import { useState, type ReactNode } from "react"
import { CatalogSearch } from "@/components/catalog-search"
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
import { lobbyStaffIds, type LobbyStaffRole } from "@/features/competition/node-utils"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { MatchMetaChips } from "@/features/site/match-meta-chips"
import { PortalTeamMark } from "@/features/site/portal-team-mark"
import type { MatchDeadlineTimers } from "@osutourney/contracts"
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
}: {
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

  return (
    <article className="match-staff-card">
      <header className="match-staff-card__header">
        <div className="match-staff-card__meta">
          <span className="match-staff-card__meta-item">
            <strong>{roundLabel}</strong>
            <span aria-hidden>·</span>
            {whenLabel}
          </span>
          <MatchMetaChips meta={displayMeta} />
        </div>
        <Toolbar className="match-staff-card__actions">
          {sheetHref ? (
            <Button size="sm" render={<Link href={sheetHref} />}>
              {t("dashboard:common.open")}
            </Button>
          ) : null}
          <RowMenu actions={menuActions.filter((action) => !action.destructive)} />
          {menuActions
            .filter((action) => action.destructive)
            .map((action) => (
              <Button
                key={action.key}
                size="sm"
                variant="destructive"
                render={action.href ? <Link href={action.href} /> : undefined}
                onClick={action.onSelect}
              >
                {action.label}
              </Button>
            ))}
        </Toolbar>
      </header>

      <div className="match-staff-card__sides portal-match-row__sides">
        <div className="portal-match-row__side">
          <span className="portal-match-row__side-tag">{t("edition.sideRed")}</span>
          <PortalTeamMark
            name={homeLabel}
            logo={homeLogo}
            country={homeCountry}
            muted={!homeId}
          />
        </div>
        <span className="portal-match-row__score" aria-label={scoreLabel ?? "vs"}>
          {scoreLabel ? (
            scoreLabel
          ) : (
            <span className="portal-match-row__sep">vs</span>
          )}
        </span>
        <div className="portal-match-row__side portal-match-row__side--away">
          <span className="portal-match-row__side-tag">{t("edition.sideBlue")}</span>
          <PortalTeamMark
            name={awayLabel}
            logo={awayLogo}
            country={awayCountry}
            muted={!awayId}
          />
        </div>
      </div>

      <div className="match-staff-card__status">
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
        <StatusChip kind="match" status={String(match.status ?? "")} />
      </div>

      <div className="match-staff-card__grid">
        <StaffSlot
          label={t("dashboard:matches.staffRef", { n: refs.length, max: STAFF_CAP.referee })}
          ids={refs}
          staffByUserId={staffByUserId}
          empty={refs.length === 0}
          disabled={!lobbyId || Boolean(busy)}
          canJoin={Boolean(user?.id)}
          joined={Boolean(user?.id && refs.includes(String(user.id)))}
          atCap={refs.length >= STAFF_CAP.referee}
          onJoinMe={() => void toggleMe("referee")}
          onClear={() => void clear("referee")}
          onAssign={(id) => void assign("referee", id)}
        />
        <StaffSlot
          label={t("dashboard:matches.staffStreamer", {
            n: streams.length,
            max: STAFF_CAP.streamer,
          })}
          ids={streams}
          staffByUserId={staffByUserId}
          empty={streams.length === 0}
          disabled={!lobbyId || Boolean(busy)}
          canJoin={Boolean(user?.id)}
          joined={Boolean(user?.id && streams.includes(String(user.id)))}
          atCap={streams.length >= STAFF_CAP.streamer}
          onJoinMe={() => void toggleMe("streamer")}
          onClear={() => void clear("streamer")}
          onAssign={(id) => void assign("streamer", id)}
        />
        <StaffSlot
          label={t("dashboard:matches.staffCaster", { n: casters.length, max: STAFF_CAP.caster })}
          ids={casters}
          staffByUserId={staffByUserId}
          empty={casters.length === 0}
          disabled={!lobbyId || Boolean(busy)}
          canJoin={Boolean(user?.id)}
          joined={Boolean(user?.id && casters.includes(String(user.id)))}
          atCap={casters.length >= STAFF_CAP.caster}
          joinLabel={t("dashboard:matches.addCaster")}
          onJoinMe={() => void toggleMe("caster")}
          onClear={() => void clear("caster")}
          onAssign={(id) => void assign("caster", id)}
        />
      </div>

    </article>
  )
}

function StaffSlot({
  label,
  ids,
  staffByUserId,
  empty,
  disabled,
  canJoin,
  joined,
  atCap,
  joinLabel,
  onJoinMe,
  onClear,
  onAssign,
}: {
  label: string
  ids: string[]
  staffByUserId: Map<string, MatchStaffPerson>
  empty: boolean
  disabled: boolean
  canJoin: boolean
  joined: boolean
  atCap: boolean
  joinLabel?: string
  onJoinMe: () => void
  onClear: () => void
  onAssign: (userId: string) => void
}) {
  const { t } = useSiteI18n()
  return (
    <div className="match-staff-card__slot">
      <Text muted className="match-staff-card__slot-label">
        {label}
      </Text>
      <div className="match-staff-card__people">
        {empty ? (
          <Text muted>{t("dashboard:matches.staffNobody")}</Text>
        ) : (
          ids.map((id) => {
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
          })
        )}
      </div>
      <Toolbar>
        <Button size="sm" variant="outline" disabled={disabled || !canJoin || (atCap && !joined)} onClick={onJoinMe}>
          {joined
            ? t("dashboard:matches.leaveRole")
            : (joinLabel ?? t("dashboard:matches.claimRole"))}
        </Button>
        {!empty ? (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onClear}>
            {t("dashboard:common.clear")}
          </Button>
        ) : null}
      </Toolbar>
      {!atCap ? (
        <CatalogSearch
          resource="users"
          placeholder={t("dashboard:lobby.userRolePlaceholder")}
          onSelect={(item) => onAssign(item.id)}
        />
      ) : null}
    </div>
  )
}
