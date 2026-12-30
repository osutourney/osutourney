"use client"

import { editionPhase } from "@/lib/edition-status"
import { cn } from "@osutourney/ui"
import { type ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/lib/ops-rows"
import { cardStaff, editionFactChips } from "@/lib/edition-card"
import type { TournamentCard } from "@/features/site/api"
import {
  Root,
  LinkSurface,
  Art,
  Identity,
  Body,
  Facts,
  Metrics,
  Staff,
  Action,
  Footer,
  Chip,
  Label,
} from "./tournament-summary-card-parts"
import "./tournament-summary-card.css"
import { TournamentPulse } from "./tournament-pulse"

export { safeBrandColor } from "./tournament-summary-card-parts"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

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

  const settings = readStoredTournamentSettings(card.settings)
  const cardTimezone =
    pickString(card, ["timezone", "time_zone"]) ||
    (typeof settings.timezone === "string" ? settings.timezone : undefined) ||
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
  const statusLabel = status ? t(`dashboard:editionPhase.${editionPhase(status)}`) : null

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
          <TournamentPulse card={card} timezone={cardTimezone} />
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
  const status = pickString(card, ["status"])
  const editionName = pickString(card, ["edition_name", "editionName"])
  const settings = readStoredTournamentSettings(card.settings)
  const timezone = pickString(card, ["timezone"]) || (typeof settings.timezone === "string" ? settings.timezone : "UTC")
  const facts = editionFactChips({
    gamemode: pickString(card, ["gamemode"]),
    teamSize: pickNumber(card, ["team_size"]),
    minRank: pickNumber(card, ["min_rank"]),
    maxRank: pickNumber(card, ["max_rank"]),
  })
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
        {editionName ? (
          <Body>
            <p className="tournament-summary-card__featured">
              <strong>{editionName}</strong>
              {status ? <Chip kind="edition" status={status} label={t(`dashboard:editionPhase.${editionPhase(status)}`)} /> : null}
            </p>
            <Facts items={facts} />
            <Metrics
              players={pickNumber(card, ["players"]) ?? 0}
              teams={pickNumber(card, ["teams"]) ?? 0}
              matches={pickNumber(card, ["matches"]) ?? 0}
            />
            <TournamentPulse card={card} timezone={timezone} />
            <Staff staff={cardStaff(card)} />
          </Body>
        ) : null}
        <Action phase={pickString(card, ["current_round"])} />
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
