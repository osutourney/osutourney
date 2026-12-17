"use client"

import { Panel, Stack } from "@osutourney/ui"
import Link from "next/link"
import { ListRow } from "@/components/list-row"
import { StatusChip } from "@/components/status-chip"
import { rowUserCountry, rowUserRank } from "@/components/entity-row-fields"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  idOf,
  playerAvatar,
  playerCountry,
  playerName,
  playerOsuId,
  sortRoster,
  teamLogo,
  teamName,
  type PortalRow,
} from "./portal-data"
import { PortalAvatar } from "./portal-team-mark"
import "@/components/list-row.css"
import "./portal-cards.css"

function PortalRosterMember({
  lng,
  player,
  captainUserId,
  playerBase,
  compact,
}: {
  lng: string
  player: PortalRow
  captainUserId: string
  playerBase?: string
  compact?: boolean
}) {
  const { t } = useSiteI18n(lng)
  const name = playerName(player)
  const id = idOf(player.id)
  const country = playerCountry(player)
  const rank = player.rank != null ? `#${String(player.rank)}` : null
  const osuId = playerOsuId(player)
  const isCaptain = Boolean(captainUserId) && idOf(player.user_id) === captainUserId
  const title =
    playerBase && id ? (
      <Link className="portal-person__name" href={`${playerBase}/${id}`}>
        {name}
      </Link>
    ) : (
      name
    )
  const roles = (
    <span className="portal-person__roles">
      {isCaptain ? <StatusChip kind="player" status="active" label={t("edition.teamCaptain")} /> : null}
      {player.isReserve ? (
        <StatusChip kind="player" status="pending" label={t("edition.teamReserve")} />
      ) : null}
    </span>
  )
  const facts = (
    <>
      {rank ? <span className="match-meta-chip match-meta-chip--strong">{rank}</span> : null}
      {country ? <span className="match-meta-chip match-meta-chip--muted">{country}</span> : null}
      {osuId ? (
        <a
          className="match-meta-chip match-meta-chip--link"
          href={`https://osu.ppy.sh/users/${osuId}`}
          target="_blank"
          rel="noreferrer"
        >
          {t("edition.openOsu")}
        </a>
      ) : null}
    </>
  )

  if (compact) {
    return (
      <Stack as="li" row between full spacing="tight" className="portal-roster__item">
        <div className="portal-person">
          <PortalAvatar name={name} src={playerAvatar(player)} />
          <div className="portal-person__body">
            {typeof title === "string" ? (
              <span className="portal-person__name">{title}</span>
            ) : (
              title
            )}
            <div className="portal-person__meta">{facts}</div>
          </div>
        </div>
        {roles}
      </Stack>
    )
  }

  return (
    <ListRow
      lead={<PortalAvatar name={name} src={playerAvatar(player)} />}
      title={title}
      caption={rank ?? undefined}
      meta={facts}
      status={roles}
    />
  )
}

export function PortalRosterList({
  lng,
  roster,
  captainUserId = "",
  playerBase,
  compact,
}: {
  lng: string
  roster: PortalRow[]
  captainUserId?: string
  playerBase?: string
  compact?: boolean
}) {
  const sorted = sortRoster(roster)
  const { t } = useSiteI18n(lng)
  if (compact) {
    return (
      <ul className="portal-team-card__roster">
        {sorted.map((player, index) => (
          <PortalRosterMember
            key={idOf(player.id) || index}
            lng={lng}
            player={player}
            captainUserId={captainUserId}
            playerBase={playerBase}
            compact
          />
        ))}
      </ul>
    )
  }
  return (
    <div className="portal-roster">
      <table className="portal-roster-table">
        <thead>
          <tr>
            <th>{t("edition.rosterColPlayer")}</th>
            <th>{t("edition.rosterColRole")}</th>
            <th>{t("edition.rosterColRank")}</th>
            <th>{t("edition.rosterColStatus")}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((player, index) => {
            const name = playerName(player)
            const id = idOf(player.id)
            const rank = player.rank != null ? `#${String(player.rank)}` : "—"
            const isCaptain = Boolean(captainUserId) && idOf(player.user_id) === captainUserId
            const role = isCaptain
              ? t("edition.teamCaptain")
              : player.isReserve
                ? t("edition.teamReserve")
                : t("edition.rosterColPlayer")
            const status = player.status != null ? String(player.status) : "—"
            const title =
              playerBase && id ? (
                <Link className="portal-person__name" href={`${playerBase}/${id}`}>
                  {name}
                </Link>
              ) : (
                name
              )
            return (
              <tr key={id || index}>
                <td>
                  <div className="portal-roster-table__player">
                    <PortalAvatar name={name} src={playerAvatar(player)} />
                    {title}
                  </div>
                </td>
                <td>{role}</td>
                <td>{rank}</td>
                <td>
                  {player.status ? <StatusChip kind="player" status={status} /> : status}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Teams list card: logo, name, seed/rank facts and the roster. */
export function PortalTeamCard({
  lng,
  team,
  roster,
  href,
  playerBase,
}: {
  lng: string
  team: PortalRow
  roster: PortalRow[]
  href: string
  playerBase: string
}) {
  const { t } = useSiteI18n(lng)
  const name = teamName(team)
  const rank = rowUserRank(team)
  const country = rowUserCountry(team)
  return (
    <Panel variant="glass" className="portal-team-card">
      <Panel.Body>
        <div className="portal-team-card__head">
          <PortalAvatar name={name} src={teamLogo(team)} size="lg" />
          <div className="portal-team-card__title">
            <Link href={href} className="portal-team-card__name">
              {name}
            </Link>
            <div className="portal-team-card__facts">
              {team.seed != null ? (
                <span>
                  {t("edition.teamSeed")} {String(team.seed)}
                </span>
              ) : null}
              {rank ? (
                <span>
                  {t("edition.teamAverageRank")} #{rank}
                </span>
              ) : null}
              {country ? <span>{country}</span> : null}
              <span>{t("edition.teamPlayers", { n: roster.length })}</span>
            </div>
          </div>
        </div>
        {roster.length > 0 ? (
          <PortalRosterList
            lng={lng}
            roster={roster}
            captainUserId={idOf(team.captain_id)}
            playerBase={playerBase}
            compact
          />
        ) : null}
      </Panel.Body>
    </Panel>
  )
}

/** Team detail header: logo, name, status and quick facts. */
export function PortalTeamHero({
  lng,
  team,
  playerCount,
}: {
  lng: string
  team: PortalRow
  playerCount: number
}) {
  const { t } = useSiteI18n(lng)
  const name = teamName(team)
  const rank = rowUserRank(team)
  const country = rowUserCountry(team)
  const facts: Array<{ label: string; value: string }> = []
  if (team.seed != null) facts.push({ label: t("edition.teamSeed"), value: String(team.seed) })
  if (rank) facts.push({ label: t("edition.teamAverageRank"), value: `#${rank}` })
  if (country) facts.push({ label: t("edition.teamCountry"), value: country })
  facts.push({ label: t("edition.players"), value: String(playerCount) })

  return (
    <Panel variant="glass">
      <Panel.Body>
        <div className="portal-team-hero">
          <PortalAvatar name={name} src={teamLogo(team)} size="lg" />
          <Stack spacing="tight">
            {team.status ? <StatusChip kind="team" status={String(team.status)} /> : null}
          </Stack>
          <div className="portal-team-hero__facts">
            {facts.map((fact) => (
              <div key={fact.label} className="portal-team-hero__fact">
                <span className="portal-team-hero__fact-label">{fact.label}</span>
                <strong>{fact.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </Panel.Body>
    </Panel>
  )
}
