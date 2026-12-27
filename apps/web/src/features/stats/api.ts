import { apiGet } from "@/lib/api"
import { env } from "@/lib/env"

/** Team seeds with their scores per map; the JSON also has every player. */
export function editionSeedsExportUrl(editionId: string | number, format: "csv" | "json", roundId?: string) {
  const round = roundId ? `&round_id=${encodeURIComponent(roundId)}` : ""
  return `${env.NEXT_PUBLIC_API_URL}/dashboard/editions/${editionId}/export/seeds?format=${format}${round}`
}

export type QualifierSeedRow = {
  id: string
  rank: number
  seed: number | null
  score: number
  advances: boolean
  provisional: boolean
  team_id: number | null
  team_name: string | null
  player_id: number | null
  osu_id: string | null
  username: string | null
  maps_played: number
  round_id: number
  round_name: string
  top_n: number | null
}

export type QualifierSeedsResponse = {
  edition_id: number
  round_id: number | null
  rounds: Array<{ id: number; name: string; has_results: boolean; final: boolean; closed: boolean }>
  rows: QualifierSeedRow[]
}

export async function getQualifierSeeds(editionId: number, roundId?: number) {
  const query = roundId == null ? "" : `?roundId=${encodeURIComponent(roundId)}`
  return apiGet<QualifierSeedsResponse>(
    `/dashboard/stats/editions/${editionId}/qualifier-seeds${query}`,
  )
}
