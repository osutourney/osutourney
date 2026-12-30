"use client"

import type { CSSProperties } from "react"
import type { SeasonId } from "@osutourney/contracts/seasonal-skin"

const PARTICLES: Record<SeasonId, number> = {
  spring: 34,
  summer: 28,
  autumn: 30,
  winter: 44,
  halloween: 14,
  christmas: 44,
}

/** Soft shapes behind the particles. No scenery: only light and colour. */
const PROPS: Record<SeasonId, readonly string[]> = {
  spring: ["ground-left", "ground-right"],
  summer: ["sun", "sun-rays"],
  autumn: ["ground-left", "ground-right"],
  winter: ["ground-left", "ground-right"],
  halloween: ["moon", "glow-left", "glow-right"],
  christmas: ["ground-left", "ground-right"],
}

const LIGHTS = 16

/** A spread that looks random and is the same on server and client. */
const scatter = (index: number, step: number, offset: number) => ((index * step + offset) % 100) / 100

function particleStyle(index: number): CSSProperties {
  const duration = 6 + scatter(index, 53, 7) * 11
  return {
    ["--fx-x" as string]: `${(scatter(index, 37, 11) * 100).toFixed(1)}%`,
    ["--fx-size" as string]: scatter(index, 29, 3).toFixed(2),
    ["--fx-duration" as string]: `${duration.toFixed(1)}s`,
    ["--fx-delay" as string]: `${(-scatter(index, 61, 19) * duration).toFixed(1)}s`,
    ["--fx-drift" as string]: `${((scatter(index, 43, 5) - 0.5) * 140).toFixed(0)}px`,
    ["--fx-opacity" as string]: (0.58 + scatter(index, 17, 1) * 0.38).toFixed(2),
  }
}

/** Christmas lights stay in the lower corners, away from the content. */
function lightStyle(index: number): CSSProperties {
  const left = index % 2 === 0
  const x = 2 + scatter(index, 31, 13) * 20
  return {
    ["--fx-x" as string]: `${(left ? x : 100 - x).toFixed(1)}%`,
    ["--fx-y" as string]: `${(62 + scatter(index, 47, 23) * 34).toFixed(1)}%`,
    ["--fx-delay" as string]: `${(-scatter(index, 59, 3) * 3).toFixed(1)}s`,
    ["--fx-duration" as string]: `${(1.8 + scatter(index, 23, 9) * 2.2).toFixed(1)}s`,
  }
}

/** Fixed, non-interactive seasonal atmosphere, painted behind the page content. */
export function SeasonAtmosphere({
  season,
}: {
  season: SeasonId | null | undefined
}) {
  if (!season) return null

  return (
    <div className={`season-fx season-fx--${season}`} aria-hidden="true">
      <div className="season-fx__wash" />
      {PROPS[season].map((prop) => (
        <i key={prop} className={`season-fx__prop season-fx__prop--${prop}`} />
      ))}
      {season === "christmas"
        ? Array.from({ length: LIGHTS }, (_, index) => (
            <i key={index} className="season-fx__light" style={lightStyle(index)} />
          ))
        : null}
      {Array.from({ length: PARTICLES[season] }, (_, index) => (
        <span key={index} className="season-fx__particle" style={particleStyle(index)} />
      ))}
    </div>
  )
}
