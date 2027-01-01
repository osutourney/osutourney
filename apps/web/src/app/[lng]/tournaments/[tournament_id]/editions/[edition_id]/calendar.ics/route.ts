import { env } from "@/lib/env"

/** The edition's matches and events as a calendar file, under the address of the public site. */
export async function GET(_request: Request, { params }: { params: Promise<{ edition_id: string }> }) {
  const { edition_id } = await params
  if (!/^\d+$/.test(edition_id)) return new Response("Not found", { status: 404 })
  const api = process.env.API_INTERNAL_URL?.replace(/\/$/, "") || env.NEXT_PUBLIC_API_URL
  const response = await fetch(`${api}/site/editions/${edition_id}/events/calendar.ics`, {
    headers: process.env.WEB_API_TOKEN ? { "x-web-token": process.env.WEB_API_TOKEN } : {},
    next: { revalidate: 300 },
  })
  if (!response.ok) return new Response("Not found", { status: response.status === 404 ? 404 : 502 })
  return new Response(await response.text(), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="edition-${edition_id}.ics"`,
    },
  })
}
