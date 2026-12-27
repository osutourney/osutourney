import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  CountryFlag,
  Text,
  Toolbar,
} from "@osutourney/ui"
import type { ReactNode } from "react"

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
}

function SideMark({
  name,
  logo,
  country,
  muted,
  align = "start",
  sideLabel,
}: {
  name: string
  logo?: string | null
  country?: string | null
  muted?: boolean
  align?: "start" | "end"
  sideLabel: string
}) {
  return (
    <div
      className={[
        "ref-match-card__side",
        align === "end" ? "ref-match-card__side--end" : "",
        muted ? "ref-match-card__side--muted" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="ref-match-card__side-tag">{sideLabel}</span>
      <span className="ref-match-card__team">
        <Avatar size="lg">
          {logo ? <AvatarImage src={logo} alt={name} /> : null}
          <AvatarFallback>{initialsOf(name)}</AvatarFallback>
        </Avatar>
        <span className="ref-match-card__team-label">
          {country ? <CountryFlag code={country} name={country} size={20} /> : null}
          <span className="ref-match-card__team-name">{name}</span>
        </span>
      </span>
    </div>
  )
}

export function RefMatchCard({
  homeLabel,
  awayLabel,
  homeLogo,
  awayLogo,
  homeCountry,
  awayCountry,
  homeMuted,
  awayMuted,
  scoreLabel,
  roundLabel,
  whenLabel,
  bestOfLabel,
  eventLabel,
  indexBadge,
  status,
  mpBadge,
  homeSideLabel,
  awaySideLabel,
  actions,
}: {
  homeLabel: string
  awayLabel: string
  homeLogo?: string | null
  awayLogo?: string | null
  homeCountry?: string | null
  awayCountry?: string | null
  homeMuted?: boolean
  awayMuted?: boolean
  scoreLabel: string
  roundLabel: string
  whenLabel: string
  bestOfLabel?: string | null
  eventLabel?: string | null
  /** Edition match index badge (`#N`), never DB id. */
  indexBadge?: ReactNode
  status?: ReactNode
  mpBadge?: ReactNode
  homeSideLabel: string
  awaySideLabel: string
  actions?: ReactNode
}) {
  const hasScore = scoreLabel !== "—"

  return (
    <article className="ref-match-card">
      <header className="ref-match-card__header">
        <div className="ref-match-card__meta">
          {indexBadge}
          <span className="ref-match-card__meta-item">
            <strong>{roundLabel}</strong>
            <span aria-hidden>·</span>
            <span>{whenLabel}</span>
          </span>
          {bestOfLabel ? (
            <span className="ref-match-card__meta-item">
              <Badge variant="outline">{bestOfLabel}</Badge>
            </span>
          ) : null}
          {eventLabel ? <Text muted className="ref-match-card__event">{eventLabel}</Text> : null}
          {mpBadge}
        </div>
        <div className="ref-match-card__aside">
          {status}
          {actions ? <Toolbar>{actions}</Toolbar> : null}
        </div>
      </header>

      <div className="ref-match-card__sides">
        <SideMark
          name={homeLabel}
          logo={homeLogo}
          country={homeCountry}
          muted={homeMuted}
          sideLabel={homeSideLabel}
        />
        <span className="ref-match-card__score" aria-label={hasScore ? scoreLabel : "vs"}>
          {hasScore ? scoreLabel : <span className="ref-match-card__vs">vs</span>}
        </span>
        <SideMark
          name={awayLabel}
          logo={awayLogo}
          country={awayCountry}
          muted={awayMuted}
          align="end"
          sideLabel={awaySideLabel}
        />
      </div>
    </article>
  )
}
