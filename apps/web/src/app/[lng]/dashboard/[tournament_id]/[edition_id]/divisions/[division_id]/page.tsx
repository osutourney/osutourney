"use client"

import { useParams } from "next/navigation"
import { LoadingState } from "@osutourney/ui"
import { useDivisionDetailPage } from "@/features/divisions/use-division-detail-page"
import { DivisionDetailView } from "@/features/divisions/division-detail-view"
import { useEditionModules } from "@/hooks/use-edition-modules"

/** One division: its lifecycle, the players or teams in it and the unassigned ones that can join. */
export default function DivisionDetailPage() {
  const model = useDivisionDetailPage()
  const { tournament_id, edition_id } = useParams<{ tournament_id: string; edition_id: string }>()
  const { modules, isLoading } = useEditionModules(edition_id, tournament_id)

  return isLoading ? <LoadingState /> : <DivisionDetailView model={model} single={!modules.multiDivision} />
}
