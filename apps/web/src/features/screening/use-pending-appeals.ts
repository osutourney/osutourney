import { useQuery } from "@tanstack/react-query"
import { listScreenings } from "@/features/dashboard/api"
import { asRecord } from "@/lib/format-record"
import { asPagedList } from "@/lib/paged-list"

/** Screening appeals still waiting for a staff decision; the edition cannot start while any remain. */
export function usePendingAppeals(editionId: string, enabled = true) {
  const query = useQuery({
    queryKey: ["screenings", editionId],
    queryFn: () => listScreenings(editionId),
    enabled,
    staleTime: 15_000,
  })
  return asPagedList(query.data ?? []).items.filter((row) => asRecord(row)?.appealStatus === "pending").length
}