"use client"

import { secondBanSchema } from "@osutourney/contracts/competition"
import { rowsOf } from "@/lib/paged-list"
import { useQuery } from "@tanstack/react-query"
import { sortBySlot } from "@osutourney/ui"
import { useMemo, useState } from "react"
import { readPoolMaps } from "@/features/competition/pool-maps"
import { getMappool, listMappools } from "@/features/mappool/api"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Draft rules of a round (`rounds.settings.draft`) as the API expects them. */
export function roundDraftRules(round: Record<string, unknown> | null, editionSettings?: unknown) {
  const edition = readStoredEditionSettings(editionSettings)
  const defaults = asRecord(asRecord(edition.match_rules ?? edition.matchRules)?.draft) ?? {}
  const draft = { ...defaults, ...(asRecord(asRecord(round?.settings)?.draft) ?? {}) }
  const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined)
  const order = (value: unknown) => (typeof value === "string" ? value : undefined)
  const streak = (value: unknown) => {
    const n = Number(value)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined
  }
  const secondBan = secondBanSchema.safeParse(draft.secondBan).data
  return {
    ...(secondBan ? { secondBan } : {}),
    bansPerTeam: Number(draft.bansPerTeam ?? 2),
    protectsPerTeam: Number(draft.protectsPerTeam ?? 1),
    bestOf: Number(draft.bestOf ?? 5),
    firstTo: Number(draft.firstTo ?? 3),
    firstPick: "roll" as const,
    ...(flag(draft.doublePick) !== undefined ? { doublePick: flag(draft.doublePick) } : {}),
    ...(flag(draft.doubleBan) !== undefined ? { doubleBan: flag(draft.doubleBan) } : {}),
    ...(order(draft.protectOrder) ? { protectOrder: order(draft.protectOrder) } : {}),
    ...(order(draft.banOrder) ? { banOrder: order(draft.banOrder) } : {}),
    ...(streak(draft.maxSameModPickStreak) != null
      ? { maxSameModPickStreak: streak(draft.maxSameModPickStreak) }
      : {}),
    ...(streak(draft.maxSameModBanStreak) != null
      ? { maxSameModBanStreak: streak(draft.maxSameModBanStreak) }
      : {}),
  }
}

/** Mappool of a round: explicit setting, otherwise the pool linked to the round. */
export function useRoundPool(
  editionId: string,
  round: Record<string, unknown> | null,
  selectedPoolId: string | undefined,
) {
  const [poolOverride, setPoolOverride] = useState("")
  const pools = useQuery({
    queryKey: ["mappools", editionId],
    queryFn: () => listMappools(editionId),
  })
  const poolRows = rowsOf(pools.data)
  const roundSettings = asRecord(round?.settings) ?? {}
  const defaultPoolId = useMemo(() => {
    const fromRound = roundSettings.mappool_id
    if (fromRound != null) return String(fromRound)
    const linked = poolRows.find(
      (pool) => round?.id != null && String(pool.round_id ?? "") === String(round.id),
    )
    return linked ? String(linked.id) : ""
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pools.data, round?.id, roundSettings.mappool_id])
  const poolId = selectedPoolId ?? (poolOverride || defaultPoolId)
  const pool = useQuery({
    queryKey: ["mappool", poolId],
    queryFn: () => getMappool(poolId),
    enabled: Boolean(poolId),
  })
  const maps = useMemo(() => readPoolMaps(pool.data), [pool.data])
  const beatmaps = useMemo(() => {
    const rows = asRecordArray(asRecord(pool.data)?.beatmaps)
    return sortBySlot(rows, (row) => String(row.slot ?? ""))
  }, [pool.data])
  return { poolId, poolRows, maps, beatmaps, poolLoading: pool.isLoading, setPoolOverride }
}
