import { redirect } from "next/navigation"

/** The community section moved into each Home; old survey messages still link here. */
export default async function TournamentCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ lng: string; tournament_id: string }>
  searchParams: Promise<{ edition?: string }>
}) {
  const { lng, tournament_id } = await params
  const { edition } = await searchParams
  const home = `/${lng}/tournaments/${tournament_id}`
  redirect(edition && /^\d{1,15}$/.test(edition) ? `${home}/editions/${edition}#reviews` : `${home}#reviews`)
}
