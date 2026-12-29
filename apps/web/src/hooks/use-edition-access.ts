"use client"

import { useQuery } from "@tanstack/react-query"
import { isApiError } from "@osutourney/api-client"
import type { StaffCapabilityName } from '@osutourney/contracts/staff-access';
import { canAny } from "@/lib/staff-access"
import { getEditionAccess } from "@/lib/dashboard-api"

/** Staff access of the signed-in user in an edition. `forbidden` means "not staff here". */
export function useEditionAccess(edition_id: string | undefined) {
  const query = useQuery({
    queryKey: ["edition-access", edition_id ?? ""],
    queryFn: () => getEditionAccess(String(edition_id)),
    enabled: Boolean(edition_id),
    staleTime: 60_000,
    retry: (count, error) => !(isApiError(error) && error.status === 403) && count < 2,
  })
  const forbidden = isApiError(query.error) && query.error.status === 403
  return {
    access: query.data ?? null,
    isLoading: query.isLoading,
    forbidden,
    error: forbidden ? null : query.error,
    refetch: query.refetch,
  }
}

/**
 * Whether the signed-in staff member holds any of the capabilities. Use it to
 * hide actions a role can never use; the API guards stay the authority.
 */
export function useEditionCan(
  edition_id: string | undefined,
  anyOf: readonly StaffCapabilityName[],
): boolean {
  const { access } = useEditionAccess(edition_id)
  return canAny(access, anyOf)
}
