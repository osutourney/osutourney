import type { Leaderboard, PlayerProfile } from '@osutourney/contracts/ratings';
import { apiGet } from "@/lib/api"

export const getLeaderboard = (period: Leaderboard["period"], page: number) =>
  apiGet<Leaderboard>(`/site/ratings/leaderboard?period=${period}&page=${page}`)

export const getPlayerProfile = (osuId: string) =>
  apiGet<PlayerProfile>(`/site/ratings/players/${encodeURIComponent(osuId)}`)
