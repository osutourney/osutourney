import type { ReactNode } from "react"
import { TournamentHubShell } from "@/components/shells/tournament-hub-shell"
import { serverApiGet, serverApiSend } from "@/lib/server-api"
import "@/components/shells/shell.css"

type Params = { lng: string; tournament_id: string }

export default async function TournamentHubLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<Params>
}) {
  const { lng, tournament_id } = await params

  let tournamentName = "Tournament"
  let tournamentIcon: string | null = null
  let editions: Record<string, unknown>[] = []
  let tournamentCard: Record<string, unknown> | null = null
  let themeSource: Record<string, unknown> | null = null

  try {
    const cards = await serverApiSend<Record<string, unknown>[]>(
      "/site/tournament-cards",
      "POST",
      { tournament_ids: [tournament_id], edition_ids: [] },
      { revalidate: 60 },
    )
    const card = Array.isArray(cards) ? cards[0] : undefined
    tournamentCard = card ?? null
    if (card) {
      tournamentName = String(card.name ?? tournamentName)
      tournamentIcon =
        typeof card.icon === "string"
          ? card.icon
          : typeof card.logoUrl === "string"
            ? card.logoUrl
            : null
      themeSource = card
    }
  } catch {
    /* keep defaults */
  }

  try {
    const rows = await serverApiGet<Record<string, unknown>[]>(
      `/site/editions?tournamentId=${encodeURIComponent(tournament_id)}`,
      { revalidate: 60 },
    )
    editions = Array.isArray(rows) ? rows : []
    if (!themeSource && editions[0]) themeSource = editions[0]
  } catch {
    editions = []
  }

  return (
    <TournamentHubShell
      lng={lng}
      tournamentId={tournament_id}
      tournamentName={tournamentName}
      tournamentIcon={tournamentIcon}
      editions={editions}
      themeSource={{
        tournament: tournamentCard ?? undefined,
        edition: themeSource ?? editions[0] ?? undefined,
      }}
    >
      {children}
    </TournamentHubShell>
  )
}
