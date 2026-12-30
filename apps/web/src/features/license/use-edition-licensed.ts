"use client"

import { useQuery } from "@tanstack/react-query"
import { getTournamentLicense, licenseQueryKey } from "./api"

/** Whether this edition has a full license; looks and room depend on it, basics never do. */
export function useEditionLicensed(tournamentId: string, editionId: string): boolean {
  const license = useQuery({
    queryKey: licenseQueryKey(tournamentId),
    queryFn: () => getTournamentLicense(tournamentId),
  })
  return license.data?.editions.some((row) => String(row.edition_id) === editionId && row.tier === "full") ?? false
}
