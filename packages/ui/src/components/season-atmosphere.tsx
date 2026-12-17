"use client"

import type { CSSProperties } from "react"

export type SeasonAtmosphereId = "spring" | "summer" | "autumn" | "winter"

const PARTICLE_COUNT = 28

/**
 * Deterministic particle layout (no Math.random) so SSR / hydration stay stable.
 * Tuned for subtle but readable seasonal atmosphere.
 */
function particleStyle(index: number): CSSProperties {
  const x = (index * 37 + 11) % 100
  const size = 5 + ((index * 5) % 9)
  const duration = 11 + (index % 9) * 1.4
  const delay = -((index * 0.73) % duration)
  const drift = ((index % 2 === 0 ? 1 : -1) * (28 + (index % 7) * 10))
  const opacity = 0.42 + ((index % 5) * 0.07)
  return {
    ["--fx-x" as string]: x,
    ["--fx-size" as string]: `${size}px`,
    ["--fx-duration" as string]: `${duration}s`,
    ["--fx-delay" as string]: `${delay}s`,
    ["--fx-drift" as string]: `${drift}px`,
    ["--fx-opacity" as string]: opacity,
  }
}

/** Fixed, non-interactive seasonal particles (sakura / motes / leaves / snow). */
export function SeasonAtmosphere({
  season,
}: {
  season: SeasonAtmosphereId | null | undefined
}) {
  if (!season) return null

  return (
    <div className={`season-fx season-fx--${season}`} aria-hidden="true">
      <div className="season-fx__wash" />
      {Array.from({ length: PARTICLE_COUNT }, (_, index) => (
        <span
          key={index}
          className="season-fx__particle"
          style={particleStyle(index)}
        />
      ))}
    </div>
  )
}
