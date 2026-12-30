"use client"

import { useParams } from "next/navigation"
import { EditionOverview } from "@/features/dashboard/edition-overview"

/**
 * The edition root is the host's overview. `layout.tsx` sends every other role
 * to the first surface of its desk before this renders.
 */
export default function EditionIndexPage() {
  const { lng, tournament_id, edition_id } = useParams<{ lng: string; tournament_id: string; edition_id: string }>()
  return <EditionOverview lng={lng} tournamentId={tournament_id} editionId={edition_id} />
}
