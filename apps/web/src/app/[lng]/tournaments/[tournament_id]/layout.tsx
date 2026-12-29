import { readTournamentLanguage, resolveEditionModules } from "@osutourney/contracts"
import { t, type Locale } from "@osutourney/i18n"
import type { ReactNode } from "react"
import { KitLabels } from "@/components/providers/kit-labels"
import { TournamentLanguage } from "@/features/i18n/tournament-locale"
import { TournamentHubShell } from "@/components/shells/tournament-hub-shell"
import { customPageItems } from "@/lib/site-nav"
import { fetchSiteTournament, fetchSiteTournamentEditions, fetchSiteTournamentPages } from "@/lib/site-seo"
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

  // Same cached reads as the edition layout below: each one reaches the API once.
  const [card, editionRows, pages] = await Promise.all([
    fetchSiteTournament(Number(tournament_id)),
    fetchSiteTournamentEditions(tournament_id),
    fetchSiteTournamentPages(tournament_id),
  ])
  const editions = editionRows ?? []
  const icon = card?.icon ?? card?.logoUrl

  const language = readTournamentLanguage(card?.settings)

  return (
    <TournamentLanguage locale={language}>
      <KitLabels lng={lng}>
        <TournamentHubShell
          lng={lng}
          tournamentId={tournament_id}
          tournamentName={typeof card?.name === "string" ? card.name : "Tournament"}
          tournamentIcon={typeof icon === "string" ? icon : null}
          editions={editions}
          pages={[
            ...(resolveEditionModules({ tournament: card }).community
              ? [{
                key: "community",
                href: `/${lng}/tournaments/${tournament_id}/community`,
                title: t((language ?? lng) as Locale, "common:community.title"),
              }]
              : []),
            ...customPageItems(`/${lng}/tournaments/${tournament_id}`, pages ?? []),
          ]}
          themeSource={{
            tournament: card ?? undefined,
            edition: card ?? editions[0] ?? undefined,
          }}
        >
          {children}
        </TournamentHubShell>
      </KitLabels>
    </TournamentLanguage>
  )
}
