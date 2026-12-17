import type { Metadata } from "next"
import { RevealPresentClient } from "./reveal-present-client"
import { serverApiGet } from "@/lib/server-api"

type Params = { lng: string; token: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { token } = await params
  try {
    const payload = await serverApiGet<Record<string, unknown>>(
      `/site/reveals/present/${encodeURIComponent(token)}`,
      { revalidate: false },
    )
    const reveal =
      (payload.reveal as Record<string, unknown> | undefined) ?? payload
    const name = String(reveal.name ?? "Mappool reveal")
    return {
      title: name,
      description: "Live present mode for an OsuTourney reveal",
      robots: { index: false, follow: false },
    }
  } catch {
    return {
      title: "Reveal present",
      robots: { index: false, follow: false },
    }
  }
}

export default async function RevealPresentPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { token } = await params
  const initial = await serverApiGet<Record<string, unknown>>(
    `/site/reveals/present/${encodeURIComponent(token)}`,
    { revalidate: false },
  ).catch(() => null)

  return <RevealPresentClient token={token} initial={initial} />
}
