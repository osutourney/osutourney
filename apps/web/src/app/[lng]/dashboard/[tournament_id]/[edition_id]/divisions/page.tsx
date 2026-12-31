"use client"

import { useParams, useRouter } from "next/navigation"
import { useEffect } from "react"
import { LoadingState } from "@osutourney/ui"
import { useDivisionsPage } from "@/features/divisions/use-divisions-page"
import { DivisionsView } from "@/features/divisions/divisions-view"
import { useEditionModules } from "@/hooks/use-edition-modules"

/** Divisions overview: create, see counts and open one to place its players and teams. */
export default function DivisionsPage() {
  const model = useDivisionsPage()
  const router = useRouter()
  const { lng, tournament_id, edition_id } = useParams<{ lng: string; tournament_id: string; edition_id: string }>()
  const { modules, isLoading } = useEditionModules(edition_id, tournament_id)
  // With one division there is no list to choose from: go to it.
  const only = !isLoading && !modules.multiDivision && model.divisionRows.length === 1 ? String(model.divisionRows[0]!.id) : null

  useEffect(() => {
    if (only) router.replace(`/${lng}/dashboard/${tournament_id}/${edition_id}/divisions/${only}`)
  }, [only, router, lng, tournament_id, edition_id])

  return isLoading || only ? <LoadingState /> : <DivisionsView model={model} />
}
