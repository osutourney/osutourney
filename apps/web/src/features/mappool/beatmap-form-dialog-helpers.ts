import { type NumericKey, type LinkKey } from "./beatmap-form-values"

export type SectionKey = "identity" | "stats" | "links" | "freemod"

export const CLOSED_SECTIONS: Record<SectionKey, boolean> = { identity: false, stats: false, links: false, freemod: false }

export type FieldErrors = Partial<Record<"slot" | "osuBeatmapId" | "mods" | "modMultipliers" | LinkKey | NumericKey, string>>

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/** What the form gives to `save`: a map with its data, wherever it is kept. */
export type BeatmapFormResult = {
  osuBeatmapId: number
  slot: string
  title: string
  artist: string
  difficulty: string
  mapper: string
  mods: string[]
  metadata: Record<string, unknown>
}
