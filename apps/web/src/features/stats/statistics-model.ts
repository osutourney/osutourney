import { type ScoreStats } from "@/lib/dashboard-api"

export type Row = Record<string, unknown>

export const EMPTY_STATS: ScoreStats = { slots: [], teams: [], players: [], leaderboards: [] }

export const formatScore = (value: number) => value.toLocaleString()
