"use client"

import "@osutourney/i18n/dashboard"
import "@/components/list-row.css"
import { useMyTeamSchedulingPage } from "@/features/scheduling/use-my-team-scheduling-page"
import { MyTeamSchedulingView } from "@/features/scheduling/my-team-scheduling-view"

export function EditionMyTeamSchedulingClient({
  lng,
  tournamentId,
  editionId,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  const model = useMyTeamSchedulingPage({ lng, tournamentId, editionId, initialEdition })

  return <MyTeamSchedulingView model={model} />
}
