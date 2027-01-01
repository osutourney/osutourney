"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import {
  IconBroadcast,
  IconCalendarTime,
  IconExternalLink,
  IconFlag,
  IconMicrophone,
  IconTrophy,
  IconVideo,
  IconX,
} from "@tabler/icons-react"
import { MATCH_PHASE_ACCENT, matchPhase } from "@osutourney/rules/match-phase"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useState, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { IconAction } from "@/components/icon-action"
import { MatchReadinessBadges } from "@/components/match-readiness-badges"
import { RowMenu, type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import {
  assignLobbyRole,
  clearLobbyRole,
  joinLobbyRole,
  leaveLobbyRole,
  removeLobbyRole,
  requestStreamerAddref,
  listStaffConflicts,
} from "@/features/competition/api"
import { LobbyStaffPeople } from "@/features/competition/lobby-staff-people"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"
import { holdsLobbyRole, type LobbyRoleAccess } from "@/features/competition/lobby-roles"
import { lobbyStaffIds, type LobbyStaffRole } from "@/features/competition/node-utils"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { MatchMetaChips } from "@/features/site/match-meta-chips"
import { PortalTeamMark } from "@/features/site/portal-team-mark"
import type { MatchDeadlineTimers } from '@osutourney/contracts/match-meta';
import type { matchDisplayMeta } from "@/features/site/portal-data"
import "@/features/site/portal-cards.css"
import "./match-card.css"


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

function outcomeOf(winner: string | null, side: string) {
  if (!winner) return undefined
  return winner === side ? "won" : "lost"
}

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
  onStaffChanged: notifyStaffChanged,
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

  const { lng, edition_id } = useParams<{ lng?: string; edition_id?: string }>()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const conflictRows = useQuery({
    queryKey: ["staff-conflicts", edition_id],
    queryFn: () => listStaffConflicts(String(edition_id)),
    enabled: Boolean(edition_id),
    staleTime: 30_000,
  })
  const conflicts = new Map(
    (conflictRows.data ?? [])
      .filter((row) => String(row.lobby_id) === lobbyId)
      .map((row) => [String(row.user_id), row.others]),
  )
  const toCome = Boolean(scheduledAt && new Date(scheduledAt).getTime() > Date.now())
  const onStaffChanged = () => {
    void qc.invalidateQueries({ queryKey: ["staff-conflicts", edition_id] })
    notifyStaffChanged()
  }
  const phase = matchPhase({
    status: String(match.status ?? ""),
    scheduledAt,
    hasTeams: Boolean(homeId && awayId),
  })
  const countdown = phase === "soon" || phase === "upcoming" || phase === "overdue" ? timeFromNow(scheduledAt, lng) : null
  const [homeScore, awayScore] = (scoreLabel ?? "").split("–").map((part) => Number.parseInt(part, 10))
  const decided =
    phase === "finished" && homeScore !== awayScore && Number.isFinite(homeScore) && Number.isFinite(awayScore)
  const leader = homeScore! > awayScore! ? "home" : "away"
  const winner = decided ? leader : null
  const refs = lobby ? lobbyStaffIds(lobby, "referee") : []
  const streams = lobby ? lobbyStaffIds(lobby, "streamer") : []
  const casters = lobby ? lobbyStaffIds(lobby, "caster") : []
  const botReferee = lobby ? readLobbySettings(lobby.settings).autorefereeEnabled === true : false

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

  async function change(role: LobbyStaffRole, userId: string, action: "remove" | "main") {
    if (!lobbyId) return
    setBusy(`${role}:${action}`)
    try {
      if (action === "remove") await removeLobbyRole(lobbyId, role, userId)
      else await assignLobbyRole(lobbyId, role, userId, true)
      notify.success(
        t(action === "remove" ? "dashboard:lobby.roleCleared" : "dashboard:lobby.roleAssigned", {
          role: roleLabel(role),
        }),
      )
      onStaffChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy("")
    }
  }

  async function addref() {
    setBusy("streamer:addref")
    try {
      await requestStreamerAddref(lobbyId)
      notify.success(t("dashboard:matches.addrefSent"))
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
    // Stepping out of a match to come tells whoever can cover it.
    if (joined && toCome && !await feedback.confirm({
      title: t("dashboard:matches.cantAttendConfirm", { role: roleLabel(role) }),
      description: t("dashboard:matches.cantAttendHint"),
    })) return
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
      {...STAFF_LOOK[role]}
      label={roleLabel(role)}
      ids={ids}
      substitutes={role !== "caster"}
      bot={role === "referee" && botReferee}
      onRemove={(id) => void change(role, id, "remove")}
      onMakeMain={(id) => void change(role, id, "main")}
      staffByUserId={staffByUserId}
      options={[...staffByUserId]
        .filter(([id, person]) => !ids.includes(id) && holdsLobbyRole(person, role))
        .map(([id, person]) => ({ value: id, label: person.name }))}
      disabled={!lobbyId || Boolean(busy)}
      canClaim={access.claim[role]}
      canAssign={access.assign}
      joined={Boolean(user?.id && ids.includes(String(user.id)))}
      leaveLabel={t(toCome ? "dashboard:matches.cantAttend" : "dashboard:matches.leaveRole")}
      conflicts={conflicts}
      onToggleMe={() => void toggleMe(role)}
      onClear={() => void clear(role)}
      onAssign={(id) => void assign(role, id)}
      onAddref={
        role === "streamer" && botReferee && mpLink && phase !== "finished" && ids.length > 0 && access.claim.streamer
          ? () => void addref()
          : undefined
      }
    />
  )

  const side = (which: "home" | "away") => {
    const home = which === "home"
    const known = home ? homeId : awayId
    return (
      <div
        className="match-card__side"
        data-side={which}
        data-outcome={outcomeOf(winner, which)}
      >
        <PortalTeamMark
          name={home ? homeLabel : awayLabel}
          logo={home ? homeLogo : awayLogo}
          country={home ? homeCountry : awayCountry}
          muted={!known}
          winner={winner === which}
          size="xl"
        />
        <span className="match-card__side-tag">
          {winner === which ? <IconTrophy size={14} aria-hidden /> : null}
          {t(home ? "edition.sideRed" : "edition.sideBlue")}
        </span>
      </div>
    )
  }

  return (
    <article className="match-card" data-phase={phase} data-accent={MATCH_PHASE_ACCENT[phase]}>
      <header className="match-card__header">
        <span className="match-card__phase">{t(`edition.matchPhase.${phase}`)}</span>
        <span className="match-card__when">
          <IconCalendarTime size={16} aria-hidden />
          {whenLabel}
          {countdown ? <strong>{countdown}</strong> : null}
        </span>
        <span className="match-card__round">{roundLabel}</span>
        <Toolbar className="match-card__actions">
          {mpLink ? (
            <IconAction
              label={t("dashboard:matches.openMp")}
              nativeButton={false}
              render={<a href={mpUrl(mpLink)} target="_blank" rel="noreferrer" />}
            >
              <IconExternalLink size={16} />
            </IconAction>
          ) : null}
          {displayMeta.vodUrl ? (
            <IconAction
              label={t("edition.matchVod")}
              nativeButton={false}
              render={<a href={displayMeta.vodUrl} target="_blank" rel="noreferrer" />}
            >
              <IconVideo size={16} />
            </IconAction>
          ) : null}
          {sheetHref ? (
            <Button size="sm" render={<Link href={sheetHref} />}>
              {t("dashboard:common.open")}
            </Button>
          ) : null}
          <RowMenu actions={menuActions} />
        </Toolbar>
      </header>

      <div className="match-card__versus">
        {side("home")}
        <span className="match-card__score" aria-label={scoreLabel ?? "vs"}>
          {scoreLabel ?? "vs"}
        </span>
        {side("away")}
      </div>

      <div className="match-card__meta">
        <MatchMetaChips meta={displayMeta} />
        <MatchReadinessBadges
          omit={["finished", "ongoing", "starts_in"]}
          input={{
            status: String(match.status ?? ""),
            scheduledAt,
            homeTeamId: homeId,
            awayTeamId: awayId,
            refereeIds: botReferee ? ["autoreferee", ...refs] : refs,
            mpLink,
            vodUrl: displayMeta.vodUrl,
            hidden: displayMeta.hidden,
            timers,
          }}
        />
      </div>

      <div className="match-card__staff">
        {slot("referee", refs)}
        {slot("streamer", streams)}
        {slot("caster", casters)}
      </div>
    </article>
  )
}

/** The multiplayer room, stored as its id or already as a link. */
const mpUrl = (value: string) =>
  /^https?:/.test(value) ? value : `https://osu.ppy.sh/community/matches/${encodeURIComponent(value)}`

/** "en 3 horas", "hace 20 minutos". */
function timeFromNow(value: string | null, lng: string | undefined): string | null {
  const at = value ? new Date(value).getTime() : Number.NaN
  if (Number.isNaN(at)) return null
  const minutes = Math.round((at - Date.now()) / 60_000)
  const format = new Intl.RelativeTimeFormat(lng === "en" ? "en" : "es", { numeric: "auto" })
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute")
  if (Math.abs(minutes) < 48 * 60) return format.format(Math.round(minutes / 60), "hour")
  return format.format(Math.round(minutes / 1440), "day")
}

const STAFF_LOOK = {
  referee: { accent: "sky", Icon: IconFlag },
  streamer: { accent: "violet", Icon: IconBroadcast },
  caster: { accent: "rose", Icon: IconMicrophone },
} as const

function StaffSlot({
  accent,
  Icon,
  label,
  ids,
  substitutes,
  bot,
  onRemove,
  onMakeMain,
  staffByUserId,
  options,
  disabled,
  canClaim,
  canAssign,
  joined,
  leaveLabel,
  conflicts,
  onToggleMe,
  onClear,
  onAssign,
  onAddref,
}: {
  accent: string
  Icon: typeof IconFlag
  label: string
  ids: string[]
  substitutes: boolean
  bot: boolean
  onRemove: (userId: string) => void
  onMakeMain: (userId: string) => void
  staffByUserId: Map<string, MatchStaffPerson>
  /** Staff with this role who are not in it yet. */
  options: { value: string; label: string }[]
  disabled: boolean
  canClaim: boolean
  canAssign: boolean
  joined: boolean
  leaveLabel: string
  conflicts: Map<string, string[]>
  onToggleMe: () => void
  onClear: () => void
  onAssign: (userId: string) => void
  onAddref?: () => void
}) {
  const { t } = useSiteI18n()
  return (
    <div className="match-staff-card__slot match-card__slot" data-accent={accent}>
      <div className="match-staff-card__slot-head">
        <Icon size={16} className="match-card__slot-icon" aria-hidden />
        <Text muted className="match-staff-card__slot-label">
          {label}{ids.length > 1 ? ` · ${ids.length}` : ""}
        </Text>
        {canAssign && ids.length > 0 ? (
          <IconAction label={t("dashboard:common.clear")} disabled={disabled} onClick={onClear}>
            <IconX size={14} />
          </IconAction>
        ) : null}
      </div>
      <div className="match-staff-card__people">
        <LobbyStaffPeople
          ids={ids}
          staffByUserId={staffByUserId}
          substitutes={substitutes}
          bot={bot}
          disabled={disabled}
          conflicts={conflicts}
          onRemove={canAssign ? onRemove : undefined}
          onMakeMain={canAssign ? onMakeMain : undefined}
        />
        {onAddref ? (
          <Button size="sm" variant="secondary" disabled={disabled} onClick={onAddref}>
            {t("dashboard:matches.requestAddref")}
          </Button>
        ) : null}
        {joined ? (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onToggleMe}>
            {leaveLabel}
          </Button>
        ) : null}
        {!joined && canClaim ? (
          <Button size="sm" variant="outline" disabled={disabled} onClick={onToggleMe}>
            {t("dashboard:matches.claimRole")}
          </Button>
        ) : null}
        {ids.length === 0 && !bot && !canClaim && !canAssign ? <Text muted>—</Text> : null}
      </div>
      {canAssign && options.length > 0 ? (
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
