"use client"

import {
  AvatarStack,
  CardActionBar,
  cn,
  IconStat,
  IconStatGroup,
  Text,
} from "@osutourney/ui"
import {
  IconRosetteDiscountCheckFilled,
  IconSwords,
  IconUser,
  IconUsersGroup,
} from "@tabler/icons-react"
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
import { type CardStaff } from "@/lib/edition-card"

export type CardCtx = {
  href?: string
}

export const TournamentCardContext = createContext<CardCtx>({})

export function formatInteger(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value)
}

export const BRAND_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Accepts only hex colours so an API value can never inject CSS. */
export function safeBrandColor(value: unknown): string | undefined {
  return typeof value === "string" && BRAND_COLOR.test(value.trim()) ? value.trim() : undefined
}

export function Root({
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

export function LinkSurface({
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

export function Art({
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

export function Identity({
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

export function Body({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("tournament-summary-card__body", className)}>{children}</div>
}

/** Plain-text facts (team format, mode, rank range…) on one muted line, no chips. */
export function Facts({ items, className }: { items: string[]; className?: string }) {
  if (!items.length) return null
  return (
    <ul className={cn("tournament-summary-card__facts", className)}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function Chip({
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
export function Metrics({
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
export function Staff({ staff, className }: { staff: CardStaff; className?: string }) {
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

export function Footer({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("tournament-summary-card__footer", className)}>{children}</div>
}

/** Bottom bar: current phase on the left, a "Details" affordance on the right. */
export function Action({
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

export function Label({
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
