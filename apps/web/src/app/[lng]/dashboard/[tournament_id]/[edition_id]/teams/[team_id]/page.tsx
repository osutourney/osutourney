"use client"

import { useTeamDetailPage } from "@/features/teams/use-team-detail-page"
import { TeamDetailView } from "@/features/teams/team-detail-view"

export default function TeamDetailPage() {
  const model = useTeamDetailPage()

  return <TeamDetailView model={model} />
}
