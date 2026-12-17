"use client"

import { Avatar, AvatarFallback, AvatarImage, CountryFlag } from "@osutourney/ui"
import { initialsOf } from "./portal-data"
import "./portal-cards.css"

/** Round avatar (image when known, initials otherwise) used for teams and people. */
export function PortalAvatar({
  name,
  src,
  size = "default",
}: {
  name: string
  src?: string | null
  size?: "default" | "sm" | "lg" | "xl"
}) {
  return (
    <Avatar size={size}>
      {src ? <AvatarImage src={src} alt={name} /> : null}
      <AvatarFallback>{initialsOf(name)}</AvatarFallback>
    </Avatar>
  )
}

export function PortalTeamMark({
  name,
  logo,
  country,
  winner,
  muted,
  size = "lg",
}: {
  name: string
  logo?: string | null
  /** ISO country for the side (team or sole player). */
  country?: string | null
  winner?: boolean
  muted?: boolean
  /** Team mark identity size — default `lg` for readable match / schedule rows. */
  size?: "default" | "sm" | "lg" | "xl"
}) {
  return (
    <span
      className={[
        "portal-team-mark",
        winner ? "portal-team-mark--winner" : "",
        muted ? "portal-team-mark--muted" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <PortalAvatar name={name} src={logo} size={size} />
      <span className="portal-team-mark__label">
        {country ? (
          <CountryFlag code={country} name={country} size={20} className="portal-team-mark__flag" />
        ) : null}
        <span className="portal-team-mark__name">{name}</span>
      </span>
    </span>
  )
}
