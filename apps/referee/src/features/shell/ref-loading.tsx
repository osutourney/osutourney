import { Spinner } from "@osutourney/ui"
import type { ReactNode } from "react"

/** Boot / route loader — brand + spinner (web RouteLoading parity). */
export function RefLoading({
  label,
  compact = false,
  brand = "OsuTourney",
}: {
  label?: ReactNode
  compact?: boolean
  brand?: string
}) {
  return (
    <div
      className={compact ? "ref-loading ref-loading--compact" : "ref-loading"}
      aria-busy
      aria-live="polite"
      aria-label={typeof label === "string" ? label : "Loading"}
    >
      <img className="ref-loading__mark" src="/brand/logo-mark.svg" alt="" width={40} height={40} />
      <p className="ref-loading__brand">{brand}</p>
      <Spinner size={compact ? "md" : "lg"} className="ref-loading__spinner" />
      {label != null ? <p className="ref-loading__label">{label}</p> : null}
    </div>
  )
}
