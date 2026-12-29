"use client"

import { getEdition } from "@/features/dashboard/api"
import { parseEntityId } from '@osutourney/contracts/ids';
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo } from "react"
import { matchesAnyPrefix, useRealtimeInvalidate } from "./use-realtime-room"

/**
 * Subscribe to Nest `edition:{id}` rooms and invalidate matching React Query keys.
 * Route params are numeric public ids; load edition once when only the route ref is known.
 */
export function useEditionRealtime(
  editionRef: string | undefined | null,
  queryKeyRoots: string[],
  eventPrefixes?: string[],
) {
  const qc = useQueryClient()
  const resolved = useQuery({
    queryKey: ["edition-realtime-id", editionRef],
    enabled: Boolean(editionRef),
    staleTime: Infinity,
    queryFn: async () => {
      const ref = String(editionRef ?? "").trim()
      if (!ref) return null
      const parsed = parseEntityId(ref)
      if (parsed) return parsed
      const row = await getEdition(ref)
      return parseEntityId(row?.id as string | number | undefined)
    },
  })

  const editionId = resolved.data ?? null
  const subscription = useMemo(
    () => (editionId ? { edition_id: editionId } : null),
    [editionId],
  )

  useRealtimeInvalidate(
    subscription,
    () => {
      for (const root of queryKeyRoots) {
        void qc.invalidateQueries({ queryKey: [root] })
      }
    },
    eventPrefixes?.length
      ? (event) => matchesAnyPrefix(event, eventPrefixes)
      : undefined,
  )
}
