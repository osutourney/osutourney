import type { StarSummary } from "../features/dashboard/api"

/** "4.12 – 6.80" for a summary, or "—" when there are no rated beatmaps. */
export function formatStarRange(summary: Pick<StarSummary, "min" | "max"> | undefined): string {
  if (!summary || summary.min === null || summary.max === null) return "—"
  return `${summary.min.toFixed(2)} – ${summary.max.toFixed(2)}`
}
