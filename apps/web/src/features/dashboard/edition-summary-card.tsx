"use client"

import { cn } from "@osutourney/ui"
import { TournamentSummaryCard } from "@/features/dashboard/tournament-summary-card"
import type { CardStaff } from "@/lib/edition-card"

type EditionBrand = {
  color?: string | null
  primary?: string | null
  icon?: string | null
  cover?: string | null
  banner?: string | null
}


function asUrl(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

/**
 * Card art for an edition. `edition.brand` is resolved by the API
 * (`resolveEditionBrandMedia`): tournament assets for live editions, the frozen
 * `settings.branding` snapshot once completed. Portal edition uploads are not used.
 */
export function editionCardArt(edition: Record<string, unknown> | null | undefined) {
  const brand = (edition?.brand ?? {}) as EditionBrand
  return asUrl(brand.cover) ?? asUrl(brand.banner) ?? asUrl(brand.icon)
}

/** Brand colour of an edition (`brand.color` / `brand.primary`), when the API resolves one. */
export function brandColorOf(edition: Record<string, unknown> | null | undefined) {
  const brand = (edition?.brand ?? {}) as EditionBrand
  return asUrl(brand.color) ?? asUrl(brand.primary)
}

/** Icon of an edition (same brand resolution as the art). */
export function editionCardIcon(edition: Record<string, unknown> | null | undefined) {
  return asUrl(((edition?.brand ?? {}) as EditionBrand).icon)
}

/**
 * Edition card in the directory look: tall banner, big round icon, tournament name, "edition ·
 * dates" line, plain facts (mode, team size, rank range), staff and a "status → Details" bar.
 * It is built from the same parts as the tournament card so both stay visually aligned.
 */
export function EditionSummaryCard({
  href,
  name,
  status,
  edition,
  coverUrl,
  iconUrl,
  tournamentName,
  tournamentIcon,
  meta,
  chips,
  dates,
  staff,
  brandColor,
  className,
  onOpen,
}: {
  href: string
  /** Runs instead of following `href` (e.g. resolve a workspace first). */
  onOpen?: () => void
  /** Edition label. */
  name: string
  /** Translated status label; shown in the bottom bar. */
  status?: string | null
  /** Edition row from the API (carries `brand`). */
  edition?: Record<string, unknown> | null
  /** Explicit art override; wins over `edition.brand`. */
  coverUrl?: string | null
  /** Explicit icon override; wins over the tournament icon and `edition.brand`. */
  iconUrl?: string | null
  /** When set, it becomes the card title and `name` the edition label under it. */
  tournamentName?: string | null
  tournamentIcon?: string | null
  /** Extra line under the title (e.g. year). */
  meta?: string | null
  /** Short facts on one line, e.g. game mode, team format, rank range. */
  chips?: string[]
  /** Date range line under the chips. */
  dates?: string | null
  /** Edition staff, most important first (`cardStaff(edition)`). */
  staff?: CardStaff
  /** Hex brand colour; wins over the one in `edition.brand`. */
  brandColor?: string | null
  className?: string
}) {
  const art = coverUrl ?? editionCardArt(edition)
  const icon = iconUrl ?? tournamentIcon ?? editionCardIcon(edition) ?? art
  return (
    <TournamentSummaryCard.Root
      href={href}
      brand={brandColor ?? brandColorOf(edition)}
      className={cn("tournament-summary-card--edition edition-summary-card", className)}>
      <TournamentSummaryCard.Link onOpen={onOpen}>
        <TournamentSummaryCard.Art src={art} />
        <TournamentSummaryCard.Identity
          icon={icon}
          name={tournamentName ?? name}
          title={tournamentName ?? name}
          edition={tournamentName ? name : null}
          date={dates}
        >
          {meta ? <p className="tournament-summary-card__meta">{meta}</p> : null}
        </TournamentSummaryCard.Identity>
        <TournamentSummaryCard.Body>
          <TournamentSummaryCard.Facts items={chips ?? []} />
          {staff ? <TournamentSummaryCard.Staff staff={staff} /> : null}
        </TournamentSummaryCard.Body>
        <TournamentSummaryCard.Action phase={status} />
      </TournamentSummaryCard.Link>
    </TournamentSummaryCard.Root>
  )
}
