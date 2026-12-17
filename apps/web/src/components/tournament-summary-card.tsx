"use client"

import { Avatar, AvatarFallback, AvatarImage, cn, Text } from "@osutourney/ui"
import Link from "next/link"
import {
  createContext,
  useContext,
  type HTMLAttributes,
  type ReactNode,
} from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { StatusChip } from "@/components/status-chip"
import { VerifiedMark } from "@/components/verified-mark"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { TournamentCard } from "@/features/site/api"
import "./tournament-summary-card.css"

type TournamentHost = {
  role?: string
  name: string
  avatar?: string
}

type CardCtx = {
  href?: string
}

const TournamentCardContext = createContext<CardCtx>({})

function pickString(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "string" && v.trim()) return v
  }
  return undefined
}

function pickNumber(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "number") return v
    if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Number(v)
  }
  return undefined
}

function pickBool(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "boolean") return v
  }
  return undefined
}

function pickHosts(card: TournamentCard): TournamentHost[] {
  const raw = card.hosts ?? card.tournament_hosts
  if (!Array.isArray(raw)) return []
  const out: TournamentHost[] = []
  for (const row of raw) {
    if (!row || typeof row !== "object") continue
    const h = row as Record<string, unknown>
    const name = typeof h.name === "string" ? h.name : undefined
    if (!name) continue
    out.push({
      role: typeof h.role === "string" ? h.role : undefined,
      name,
      avatar: typeof h.avatar === "string" ? h.avatar : undefined,
    })
  }
  return out
}

function formatInteger(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value)
}

function formatRankRange(min?: number | null, max?: number | null, locale = "en") {
  if (min == null && max == null) return ""
  if (min != null && max != null) {
    return `${formatInteger(min, locale)} – ${formatInteger(max, locale)}`
  }
  if (min != null) return `≥ ${formatInteger(min, locale)}`
  return `≤ ${formatInteger(max!, locale)}`
}

function Root({
  href,
  className,
  children,
  ...props
}: {
  href?: string
  className?: string
  children: ReactNode
} & HTMLAttributes<HTMLElement>) {
  return (
    <TournamentCardContext.Provider value={{ href }}>
      <article className={cn("tournament-summary-card hover-card", className)} {...props}>
        {children}
      </article>
    </TournamentCardContext.Provider>
  )
}

function LinkSurface({
  className,
  children,
  onOpen,
}: {
  className?: string
  children: ReactNode
  /** Runs instead of following `href` (e.g. resolve a workspace first). */
  onOpen?: () => void
}) {
  const { href } = useContext(TournamentCardContext)
  if (!href) {
    return <div className={cn("tournament-summary-card__link", className)}>{children}</div>
  }
  return (
    <Link
      href={href}
      className={cn("tournament-summary-card__link", className)}
      onClick={
        onOpen
          ? (event) => {
              event.preventDefault()
              onOpen()
            }
          : undefined
      }
    >
      {children}
    </Link>
  )
}

function Art({
  src,
  className,
}: {
  src?: string | null
  className?: string
}) {
  return (
    <div className={cn("tournament-summary-card__art", className)}>
      <div className="cover-zoom">
        {src ? (
          <img src={src} alt="" className="tournament-summary-card__image" loading="lazy" />
        ) : (
          <div className="tournament-summary-card__fallback" />
        )}
        <div className="tournament-summary-card__shade" />
      </div>
    </div>
  )
}

function Identity({
  icon,
  name,
  title,
  edition,
  className,
  children,
}: {
  icon?: string | null
  name: string
  title: string
  edition?: string | null
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn("tournament-summary-card__identity", className)}>
      <EntityThumb
        kind="icon"
        src={icon ?? undefined}
        name={name}
        className="tournament-summary-card__icon"
      />
      <div className="tournament-summary-card__headline">
        <p className="tournament-summary-card__title">{title}</p>
        {edition ? <p className="tournament-summary-card__edition">{edition}</p> : null}
        {children}
      </div>
    </div>
  )
}

function Body({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("tournament-summary-card__body", className)}>{children}</div>
}

function Chips({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("tournament-summary-card__chips", className)}>{children}</div>
}

function Chip({
  kind,
  status,
  label,
}: {
  kind?: "edition" | "round"
  status?: string
  label?: string
}) {
  if (!status && !label) return null
  return (
    <StatusChip
      kind={kind ?? "edition"}
      status={status || "upcoming"}
      label={label}
    />
  )
}

function Metrics({
  players,
  teams,
  matches,
  locale,
  className,
  children,
}: {
  players?: number
  teams?: number
  matches?: number
  locale?: string
  className?: string
  children?: ReactNode
}) {
  const { lng, t } = useSiteI18n()
  const loc = locale ?? lng
  return (
    <dl className={cn("tournament-summary-card__metrics", className)}>
      {players != null ? (
        <div>
          <dt>{t("ops.card.players")}</dt>
          <dd>{formatInteger(players, loc)}</dd>
        </div>
      ) : null}
      {teams != null ? (
        <div>
          <dt>{t("ops.card.teams")}</dt>
          <dd>{formatInteger(teams, loc)}</dd>
        </div>
      ) : null}
      {matches != null ? (
        <div>
          <dt>{t("ops.card.matches")}</dt>
          <dd>{formatInteger(matches, loc)}</dd>
        </div>
      ) : null}
      {children}
    </dl>
  )
}

function Hosts({
  hosts,
  className,
}: {
  hosts: TournamentHost[]
  className?: string
}) {
  if (!hosts.length) return null
  return (
    <ul className={cn("tournament-summary-card__hosts", className)}>
      {hosts.slice(0, 3).map((host) => (
        <li key={`${host.role ?? "host"}-${host.name}`} title={host.name}>
          <Avatar className="tournament-summary-card__avatar">
            <AvatarImage src={host.avatar} alt="" />
            <AvatarFallback>{host.name.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="tournament-summary-card__host-name">{host.name}</span>
        </li>
      ))}
      {hosts.length > 3 ? (
        <li className="tournament-summary-card__more">+{hosts.length - 3}</li>
      ) : null}
    </ul>
  )
}

function Footer({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("tournament-summary-card__footer", className)}>{children}</div>
}

function Label({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <Text muted className={cn("kit-text kit-text--xs kit-text--muted", className)}>
      {children}
    </Text>
  )
}

/** Default composed card — same look as the public directory. */
function TournamentSummaryCardDefault({
  card,
  href,
  footer,
  className,
  chips,
  labels,
}: {
  card: TournamentCard
  href: string
  footer?: ReactNode
  className?: string
  /** Extra chips after status / round / verified */
  chips?: ReactNode
  /** Extra text labels in the chips row */
  labels?: ReactNode
}) {
  const { lng } = useSiteI18n()
  const name = pickString(card, ["name", "title"]) ?? "Tournament"
  const editionName = pickString(card, ["edition_name", "editionName"])
  const editionLabel =
    editionName && editionName.trim() && editionName !== name ? editionName : undefined
  const icon = pickString(card, ["icon", "iconUrl", "favicon", "logoUrl", "logo"])
  const art =
    pickString(card, ["banner", "bannerUrl", "cover", "coverUrl"]) ??
    card.coverUrl ??
    icon ??
    undefined
  const status = pickString(card, ["status"])
  const currentRound = pickString(card, ["current_round", "currentRound"])
  const currentRoundStatus = pickString(card, ["current_round_status", "currentRoundStatus"])
  const gamemode = pickString(card, ["gamemode", "game_mode", "mode"])
  const format = pickString(card, ["format"])
  const teamSize = pickNumber(card, ["team_size", "teamSize"])
  const players = pickNumber(card, ["players", "player_count"]) ?? 0
  const teams = pickNumber(card, ["teams", "team_count"]) ?? 0
  const matches = pickNumber(card, ["matches", "match_count"]) ?? 0
  const minRank = pickNumber(card, ["min_rank", "minRank"])
  const maxRank = pickNumber(card, ["max_rank", "maxRank"])
  const isVerified = pickBool(card, ["is_verified", "isVerified", "verified"])
  const hosts = pickHosts(card)
  const startsAt = pickString(card, ["starts_at", "startsAt"])
  const endsAt = pickString(card, ["ends_at", "endsAt"])
  const regOpens = pickString(card, ["registration_opens_at", "registrationOpensAt"])
  const regCloses = pickString(card, ["registration_closes_at", "registrationClosesAt"])

  const settings =
    card.settings && typeof card.settings === "object" && !Array.isArray(card.settings)
      ? (card.settings as Record<string, unknown>)
      : null
  const cardTimezone =
    pickString(card, ["timezone", "time_zone"]) ||
    (typeof settings?.timezone === "string" ? settings.timezone : undefined) ||
    "UTC"
  const formatDate = (iso?: string) => {
    if (!iso) return null
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    try {
      return new Intl.DateTimeFormat(lng, {
        dateStyle: "medium",
        timeZone: cardTimezone,
      }).format(d)
    } catch {
      return new Intl.DateTimeFormat(lng, { dateStyle: "medium" }).format(d)
    }
  }
  const dateLabel = (() => {
    const start = formatDate(startsAt)
    const end = formatDate(endsAt)
    if (start && end) return `${start} – ${end}`
    if (start) return start
    const open = formatDate(regOpens)
    const close = formatDate(regCloses)
    if (open && close) return `${open} – ${close}`
    return open ?? close
  })()

  const infoBits = [
    gamemode ?? null,
    teamSize != null ? `${formatInteger(teamSize, lng)}v${formatInteger(teamSize, lng)}` : null,
    format ?? null,
    dateLabel,
  ].filter(Boolean) as string[]

  return (
    <Root href={href} className={className}>
      <LinkSurface>
        <Art src={art} />
        <Identity
          icon={icon}
          name={name}
          title={name}
          edition={editionLabel}
        />
        <Body>
          <Chips>
            {status ? <Chip kind="edition" status={status} /> : null}
            {currentRound ? (
              <Chip kind="round" status={currentRoundStatus || "upcoming"} label={currentRound} />
            ) : null}
            <VerifiedMark show={isVerified} />
            {minRank != null || maxRank != null ? (
              <Label>{formatRankRange(minRank, maxRank, lng)}</Label>
            ) : null}
            {infoBits.map((bit) => (
              <Label key={bit}>{bit}</Label>
            ))}
            {chips}
            {labels}
          </Chips>
          <Metrics players={players} teams={teams} matches={matches} />
          <Hosts hosts={hosts} />
        </Body>
      </LinkSurface>
      {footer ? <Footer>{footer}</Footer> : null}
    </Root>
  )
}

/**
 * Simple dashboard card: cover, large round icon, tournament name and how many
 * editions it has. Status, rounds, metrics and hosts live on the edition card.
 */
function TournamentSummaryCardCompact({
  card,
  href,
  className,
}: {
  card: TournamentCard
  href: string
  className?: string
}) {
  const { t } = useSiteI18n()
  const name = pickString(card, ["name", "title"]) ?? "Tournament"
  const icon = pickString(card, ["icon", "iconUrl", "favicon", "logoUrl", "logo"])
  const art =
    pickString(card, ["banner", "bannerUrl", "cover", "coverUrl"]) ??
    card.coverUrl ??
    icon ??
    undefined
  const editionCount = pickNumber(card, ["edition_count", "editionCount"]) ?? 0
  return (
    <Root href={href} className={cn("tournament-summary-card--compact", className)}>
      <LinkSurface>
        <Art src={art} />
        <Identity icon={icon} name={name} title={name}>
          <p className="tournament-summary-card__edition">
            {editionCount === 1
              ? t("tournaments.editionCountOne")
              : t("tournaments.editionCount", { count: editionCount })}
          </p>
        </Identity>
      </LinkSurface>
    </Root>
  )
}

export const TournamentSummaryCard = Object.assign(TournamentSummaryCardDefault, {
  Compact: TournamentSummaryCardCompact,
  Root,
  Link: LinkSurface,
  Art,
  Identity,
  Body,
  Chips,
  Chip,
  Metrics,
  Hosts,
  Footer,
  Label,
})
