import type { DraftSide } from "@/features/competition/node-utils"

/** Picks the value that belongs to a draft side, or the fallback when there is no side. */
export function draftSideValue<T, F>(side: DraftSide | undefined, red: T, blue: T, fallback: F): T | F {
  if (side === "red") return red
  if (side === "blue") return blue
  return fallback
}

/** The side with the higher series score; undefined while tied. */
export function draftScoreWinner<T>(score: { red: number; blue: number }, red: T, blue: T): T | undefined {
  if (score.red === score.blue) return undefined
  return score.red > score.blue ? red : blue
}

export function skipDraftForFormat(format: string | undefined): boolean {
  return format === "qualifier" || format === "play_all"
}