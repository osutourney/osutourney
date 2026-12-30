"use client"

import { useDivisionDetailPage } from "@/features/divisions/use-division-detail-page"
import { DivisionDetailView } from "@/features/divisions/division-detail-view"

/** One division: its lifecycle, the players or teams in it and the unassigned ones that can join. */
export default function DivisionDetailPage() {
  const model = useDivisionDetailPage()

  return <DivisionDetailView model={model} />
}
