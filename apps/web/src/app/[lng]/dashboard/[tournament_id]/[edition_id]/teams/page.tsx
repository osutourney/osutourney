"use client"

import { useTeamsPage } from "@/features/teams/use-teams-page"
import { TeamsView } from "@/features/teams/teams-view"

/**
 * Dashboard teams: view roster cards and assign / move registered players onto a team.
 * Creating, balancing, repairing, or deleting teams is intentionally out of scope here.
 */
export default function TeamsPage() {
  const model = useTeamsPage()

  return <TeamsView model={model} />
}
