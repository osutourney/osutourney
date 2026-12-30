"use client"

import "@osutourney/i18n/dashboard"
import { useMyTeamsPage } from "@/features/dashboard/use-my-teams-page"
import { MyTeamsView } from "@/features/dashboard/my-teams-view"

export function MyTeamsClient({ lng }: { lng: string }) {
  const model = useMyTeamsPage({ lng })

  return <MyTeamsView model={model} />
}
