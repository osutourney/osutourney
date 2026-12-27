import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react"
import { CountryFlag } from "../components/country-flag"
import { cn } from "../lib/cn"
import { EntityAvatar } from "./entity-avatar"

export type MatchupSide = {
  name?: string
  image?: string | null
  /** Two-letter country code. */
  flag?: string | null
  score?: ReactNode
  /** Page of this side. */
  href?: string
  /** Above the name: `Red`, `Home`… */
  label?: ReactNode
  color?: string
  /** What decides this side while nobody is in it: `Winner of #12`. */
  from?: ReactNode
}

export type MatchupProps = Omit<ComponentPropsWithoutRef<"article">, "title"> & {
  a: MatchupSide
  b: MatchupSide
  winner?: "a" | "b"
  /** Page of the match: the whole card opens it. */
  href?: string
  number?: ReactNode
  /** Round, format… */
  title?: ReactNode
  time?: ReactNode
  status?: ReactNode
  live?: boolean
  /** `lg` is the head of the page of a match. */
  size?: "md" | "lg"
  /** Under the score: badges, buttons. */
  children?: ReactNode
}

const has = (value: ReactNode) => value !== undefined && value !== null && value !== ""

function Side({ side, name, won, lost }: { side: MatchupSide; name: "a" | "b"; won: boolean; lost: boolean }) {
  const text = side.name || side.from || "—"
  return (
    <div
      className={cn("kit-matchup__side", `kit-matchup__side--${name}`, {
        "is-winner": won,
        "is-loser": lost,
        "is-pending": !side.name,
      })}
      style={side.color ? ({ "--kit-side": side.color } as CSSProperties) : undefined}
    >
      <EntityAvatar className="kit-matchup__avatar" name={side.name || "?"} src={side.image} />
      <span className="kit-matchup__who">
        {side.label ? <span className="kit-matchup__label">{side.label}</span> : null}
        <span className="kit-matchup__name">
          {side.flag ? <CountryFlag code={side.flag} size={16} /> : null}
          {side.href ? <a className="kit-matchup__link" href={side.href}>{text}</a> : <span>{text}</span>}
        </span>
      </span>
      {has(side.score) ? <span className="kit-matchup__score">{side.score}</span> : null}
    </div>
  )
}

/**
 * A match between two sides. It reads across, and one side over the other when it is narrow (a
 * column of a bracket, a phone): it follows the width of its box, not of the screen.
 */
export function Matchup({
  a, b, winner, href, number, title, time, status, live, size = "md", className, children, ...props
}: MatchupProps) {
  const top = has(number) || has(title) || has(time) || has(status)
  const sideOf = (side: MatchupSide) => side.name || (typeof side.from === "string" ? side.from : "—")
  return (
    <article
      {...props}
      className={cn("kit-matchup", `kit-matchup--${size}`, live && "kit-matchup--live", href && "kit-matchup--link", className)}
    >
      {href ? <a className="kit-matchup__open" href={href} aria-label={`${sideOf(a)} – ${sideOf(b)}`} /> : null}
      <div className="kit-matchup__card">
        {top ? (
          <div className="kit-matchup__top">
            {has(number) ? <span className="kit-matchup__number">#{number}</span> : null}
            {has(title) ? <span>{title}</span> : null}
            {has(time) ? <span className="kit-matchup__time">{time}</span> : null}
            {has(status) ? (
              <span className={cn("badge badge--outline kit-matchup__status", live ? "status-chip__danger" : "status-chip__neutral")}>
                {status}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="kit-matchup__sides">
          <Side side={a} name="a" won={winner === "a"} lost={winner === "b"} />
          <span className="kit-matchup__versus" aria-hidden>
            {has(a.score) || has(b.score) ? "–" : "vs"}
          </span>
          <Side side={b} name="b" won={winner === "b"} lost={winner === "a"} />
        </div>
        {children ? <div className="kit-matchup__content">{children}</div> : null}
      </div>
    </article>
  )
}
