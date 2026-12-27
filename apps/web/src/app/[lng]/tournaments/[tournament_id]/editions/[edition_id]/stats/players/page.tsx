import { redirect } from "next/navigation"

type Params = { lng: string; tournament_id: string; edition_id: string }

export default async function EditionStatsPlayersPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  redirect(
    `/${lng}/tournaments/${tournament_id}/editions/${edition_id}/stats?tab=players`,
  )
}