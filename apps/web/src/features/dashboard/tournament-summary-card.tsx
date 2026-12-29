"use client"

import {
  AvatarStack,
  CardActionBar,
  cn,
  IconStat,
  IconStatGroup,
  Text,
} from "@osutourney/ui"
import { IconRosetteDiscountCheckFilled, IconSwords, IconUser, IconUsersGroup } from "@tabler/icons-react"
import Link from "next/link"
import {
  createContext,
  useContext,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import { cardStaff, editionFactChips, type CardStaff } from "@/lib/edition-card"
import type { TournamentCard } from "@/features/site/api"
import "./tournament-summary-card.css"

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

function formatInteger(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value)
}

const BRAND_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Accepts only hex colours so an API value can never inject CSS. */
export function safeBrandColor(value: unknown): string | undefined {
  return typeof value === "string" && BRAND_COLOR.test(value.trim()) ? value.trim() : undefined
}

function Root({
  href,
  brand,
  className,
  style,
  children,
  ...props
}: {
  href?: string
  /** Brand colour (hex) of the tournament; the platform blue is used when absent. */
  brand?: string | null
  className?: string
  children: ReactNode
} & HTMLAttributes<HTMLElement>) {
  const color = safeBrandColor(brand)
  return (
    <TournamentCardContext.Provider value={{ href }}>
      <article
        className={cn("tournament-summary-card brand-scope hover-card", className)}
        style={color ? ({ ...style, "--brand-color": color } as CSSProperties) : style}
        {...props}
      >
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
  children,
}: {
  src?: string | null
  className?: string
  /** Overlay pinned to the top-right corner of the banner (e.g. a status chip). */
  children?: ReactNode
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
      {children ? <div className="tournament-summary-card__art-badge">{children}</div> : null}
    </div>
  )
}

function Identity({
  icon,
  name,
  title,
  edition,
  date,
  verified,
  className,
  children,
}: {
  icon?: string | null
  name: string
  title: string
  edition?: string | null
  /** Date range shown after the edition label on the same line. */
  date?: string | null
  verified?: boolean
  className?: string
  children?: ReactNode
}) {
  const { t } = useSiteI18n()
  return (
    <div className={cn("tournament-summary-card__identity", className)}>
      <EntityThumb
        kind="icon"
        src={icon ?? undefined}
        name={name}
        className="tournament-summary-card__icon"
      />
      <div className="tournament-summary-card__headline">
        <p className="tournament-summary-card__title" title={title}>
          <span className="tournament-summary-card__title-text">{title}</span>
          {verified ? (
            <IconRosetteDiscountCheckFilled
              size={18}
              className="tournament-summary-card__verified"
              aria-label={t("verified.badge")}
            />
          ) : null}
        </p>
        {edition || date ? (
          <p className="tournament-summary-card__subline">
            {edition ? <span className="tournament-summary-card__edition">{edition}</span> : null}
            {date ? <span className="tournament-summary-card__date">{date}</span> : null}
          </p>
        ) : null}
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

/** Plain-text facts (team format, mode, rank range…) on one muted line, no chips. */
function Facts({ items, className }: { items: string[]; className?: string }) {
  if (!items.length) return null
  return (
    <ul className={cn("tournament-summary-card__facts", className)}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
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

/** Players / teams / matches with an icon, the number and a "what is this" tooltip. */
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
    <IconStatGroup className={className}>
      {players != null ? (
        <IconStat
          icon={<IconUser size={22} />}
          value={formatInteger(players, loc)}
          label={t("ops.card.players")}
          hint={t("ops.card.playersHint")}
        />
      ) : null}
      {teams != null ? (
        <IconStat
          icon={<IconUsersGroup size={22} />}
          value={formatInteger(teams, loc)}
          label={t("ops.card.teams")}
          hint={t("ops.card.teamsHint")}
        />
      ) : null}
      {matches != null ? (
        <IconStat
          icon={<IconSwords size={22} />}
          value={formatInteger(matches, loc)}
          label={t("ops.card.matches")}
          hint={t("ops.card.matchesHint")}
        />
      ) : null}
      {children}
    </IconStatGroup>
  )
}

/**
 * Staff avatars, most important first (host, co-host, …) as the API ranks them, with a
 * "+N" for the rest. Hover shows "name · role".
 */
function Staff({ staff, className }: { staff: CardStaff; className?: string }) {
  const { t } = useSiteI18n()
  if (!staff.people.length) return null
  return (
    <AvatarStack
      aria-label={t("ops.card.staff")}
      className={cn("tournament-summary-card__staff", className)}
      total={staff.total}
      people={staff.people.map((person) => ({
        name: person.name,
        avatar: person.avatar,
        label: person.role ? `${person.name} · ${humanizeOptionLabel(person.role)}` : person.name,
      }))}
    />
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

/** Bottom bar: current phase on the left, a "Details" affordance on the right. */
function Action({
  phase,
  className,
}: {
  phase?: string | null
  className?: string
}) {
  const { t } = useSiteI18n()
  return (
    <CardActionBar
      phase={phase}
      phaseTitle={t("ops.card.phase")}
      actionLabel={t("ops.card.details")}
      className={className}
    />
  )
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
  labels,
}: {
  card: TournamentCard
  href: string
  footer?: ReactNode
  className?: string
  /** Extra facts appended to the facts line (e.g. "Staff"). */
  labels?: string[]
}) {
  const { lng, t } = useSiteI18n()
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
  const gamemode = pickString(card, ["gamemode", "game_mode", "mode"])
  const format = pickString(card, ["format"])
  const teamSize = pickNumber(card, ["team_size", "teamSize"])
  const players = pickNumber(card, ["players", "player_count"]) ?? 0
  const teams = pickNumber(card, ["teams", "team_count"]) ?? 0
  const matches = pickNumber(card, ["matches", "match_count"]) ?? 0
  const minRank = pickNumber(card, ["min_rank", "minRank"])
  const maxRank = pickNumber(card, ["max_rank", "maxRank"])
  const isVerified = pickBool(card, ["is_verified", "isVerified", "verified"])
  const staff = cardStaff(card)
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

  // Same facts, order and wording as the edition card (`editionFactChips`), plus the format.
  const facts = [
    ...editionFactChips({ gamemode, teamSize, minRank, maxRank }),
    ...(format ? [humanizeOptionLabel(format)] : []),
    ...(labels ?? []),
  ]
  const statusLabel = status ? t(`dashboard:editionStatus.${status}`) : null

  return (
    <Root
      href={href}
      brand={pickString(card, ["brand_color", "brandColor", "accent_color", "primary_color"])}
      className={cn("tournament-summary-card--edition", className)}
    >
      <LinkSurface>
        <Art src={art} />
        <Identity
          icon={icon}
          name={name}
          title={name}
          edition={editionLabel}
          date={dateLabel}
          verified={isVerified}
        />
        <Body>
          <Facts items={facts} />
          <Metrics players={players} teams={teams} matches={matches} />
          <Staff staff={staff} />
        </Body>
        <Action phase={currentRound ?? statusLabel} />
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
    <Root
      href={href}
      brand={pickString(card, ["brand_color", "brandColor", "accent_color", "primary_color"])}
      className={cn("tournament-summary-card--compact", className)}
    >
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
  Facts,
  Chip,
  Metrics,
  Staff,
  Action,
  Footer,
  Label,
})
