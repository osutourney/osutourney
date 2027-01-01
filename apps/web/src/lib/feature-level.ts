import type { EditionSurfaceKey } from "@/lib/dashboard-surfaces"

/**
 * How much a screen or block matters to run a tournament:
 * `required` must be filled, `optional` can be left alone, `advanced` is for special formats.
 */
export type FeatureLevel = "required" | "optional" | "advanced"

/** Edition pages that a tournament runs fine without; the rest are its core. */
export const SURFACE_LEVEL: Partial<Record<EditionSurfaceKey, FeatureLevel>> = {
  groups: "optional",
  stats: "optional",
  divisions: "optional",
  screenings: "optional",
  eligibility: "optional",
  scheduling: "optional",
  staff: "optional",
  discord: "optional",
  portal: "optional",
  events: "optional",
  audit: "advanced",
}

export const SETTINGS_TAB_LEVEL: Record<string, FeatureLevel> = {
  general: "required",
  schedule: "required",
  rules: "required",
  roster: "advanced",
  colors: "optional",
  irc: "advanced",
  advanced: "advanced",
}
