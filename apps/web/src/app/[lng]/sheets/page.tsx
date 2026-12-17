import { redirect } from "next/navigation"

/** The workspace list now lives in My teams. */
export default async function SheetsRedirectPage({
  params,
}: {
  params: Promise<{ lng: string }>
}) {
  const { lng } = await params
  redirect(`/${lng}/my-teams`)
}
