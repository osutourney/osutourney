import { Spinner } from "@osutourney/ui"
import type { ReactNode } from "react"
import "./route-loading.css"

/**
 * Theme-neutral route / gate loader — brand + monochrome spinner.
 * No skeleton bars, no --primary tint (avoids harsh theme flashes).
 */
export function RouteLoading({
  label,
  compact = false,
  brand = "OsuTourney",
}: {
  label?: ReactNode
  compact?: boolean
  brand?: string
  /** @deprecated Ignored — kept so call sites with `rows` still typecheck. */
  rows?: number
}) {
  return (
    <div
      className={compact ? "app-loading app-loading--compact" : "app-loading"}
      aria-busy
      aria-live="polite"
      aria-label={typeof label === "string" ? label : "Loading"}
    >
      <p className="app-loading__brand">{brand}</p>
      <Spinner size={compact ? "md" : "lg"} className="app-loading__spinner" />
      {label != null ? <p className="app-loading__label">{label}</p> : null}
    </div>
  )
}
