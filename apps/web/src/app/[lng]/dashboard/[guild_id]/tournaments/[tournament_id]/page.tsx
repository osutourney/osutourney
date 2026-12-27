import { redirect } from "next/navigation"

/** The tournament landing is its editions list. */
export default async function DashboardTournamentPage({
  params,
}: {
  params: Promise<{ lng: string; guild_id: string; tournament_id: string }>
}) {
  const { lng, guild_id, tournament_id } = await params
  redirect(`/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions`)
}
