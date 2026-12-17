import { apiGet } from "@/lib/api"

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
  lobby_id: number
  lobby_name: string
  round_id: number | null
  round_name: string | null
  top_n: number | null
  applied_at: string | null
}

export type QualifierSeedsResponse = {
  edition_id: number
  round_id: number | null
  rounds: Array<{ id: number; name: string; has_results: boolean }>
  rows: QualifierSeedRow[]
}

export async function getQualifierSeeds(editionId: number, roundId?: number) {
  const query = roundId == null ? "" : `?roundId=${encodeURIComponent(roundId)}`
  return apiGet<QualifierSeedsResponse>(
    `/dashboard/stats/editions/${editionId}/qualifier-seeds${query}`,
  )
}
