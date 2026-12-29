import { Suspense } from "react"
import { CommunityPage } from "@/features/community/community-page"
import "@/features/community/thread.css"

export default async function TournamentCommunityPage({
  params,
}: {
  params: Promise<{ lng: string; tournament_id: string }>
}) {
  const { tournament_id } = await params
  return (
    <Suspense>
      <CommunityPage tournamentId={tournament_id} />
    </Suspense>
  )
}
