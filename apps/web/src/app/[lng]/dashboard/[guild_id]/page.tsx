import { redirect } from "next/navigation"

/** The community landing is its tournaments list. */
export default async function GuildHomePage({
  params,
}: {
  params: Promise<{ lng: string; guild_id: string }>
}) {
  const { lng, guild_id } = await params
  redirect(`/${lng}/dashboard/${guild_id}/tournaments`)
}
