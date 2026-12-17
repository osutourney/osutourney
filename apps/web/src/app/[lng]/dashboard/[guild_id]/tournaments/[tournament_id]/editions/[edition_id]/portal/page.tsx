import { redirect } from "next/navigation"

type Params = {
  lng: string
  guild_id: string
  tournament_id: string
  edition_id: string
}

/** Customize entry → full-screen portal editor. */
export default async function PortalCustomizePage({ params }: { params: Promise<Params> }) {
  const { lng, guild_id, tournament_id, edition_id } = await params
  redirect(
    `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/portal/editor`,
  )
}
