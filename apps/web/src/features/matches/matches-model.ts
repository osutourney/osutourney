import { readMatchMeta } from "@osutourney/contracts/match-meta"
import { type Row } from "@/features/matches/match-rows"

export const FILTER_KEYS = ["q", "division", "round", "status"] as const

export function streamUrlOf(match: Row): string | null {
  const url = readMatchMeta(match.result).streamUrl
  return typeof url === "string" && /^https?:\/\//.test(url) ? url : null
}
