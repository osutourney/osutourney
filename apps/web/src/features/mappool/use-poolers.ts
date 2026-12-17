"use client"

import { useQuery } from "@tanstack/react-query"
import { rowUserAvatar, rowUserDisplayName } from "@/components/entity-row-fields"
import { listStaff } from "@/features/dashboard/api"
import { filterPoolerRows, type Pooler } from "./poolers"

const NO_POOLERS: Pooler[] = []

function toPoolers(staff: unknown): Pooler[] {
  return filterPoolerRows(staff).map((row, index) => ({
    id: String(row.user_id ?? row.id ?? index),
    name: rowUserDisplayName(row),
    avatar: rowUserAvatar(row),
  }))
}

/** Edition mappoolers (the choices when crediting a beatmap). Shares the Staff page cache; a failed load yields no choices. */
export function useDashboardPoolers(editionId: string): Pooler[] {
  const query = useQuery({
    queryKey: ["staff", editionId],
    queryFn: () => listStaff({ edition_id: editionId }),
    staleTime: 60_000,
    select: toPoolers,
  })
  return query.data ?? NO_POOLERS
}
