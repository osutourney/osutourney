"use client"

import type { EditionPortalDto, PortalPageDto } from "@osutourney/contracts"
import { PortalPageRenderer } from "@osutourney/portal"
import { LoadingState } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  findPortalSystemPage,
  renderPortalModule,
} from "@/features/portal-editor/portal-module-registry"
import {
  getSiteTournamentPortal,
} from "@/features/site/api"
import { TournamentEditionGrid } from "@/features/site/tournament-edition-grid"

function defaultTournamentHomePage(): PortalPageDto {
  return {
    id: "home",
    slug: "home",
    title: "Home",
    published: true,
    order: 0,
    kind: "system",
    systemKey: "home",
    blocks: [
      {
        id: "tournament-editions",
        type: "module_edition_grid",
        style: {},
        props: {},
      },
    ],
  }
}

export function TournamentDetailClient({
  lng,
  tournamentId,
  initialTournament,
  initialEditions,
}: {
  lng: string
  tournamentId: string
  initialTournament?: Record<string, unknown> | null
  initialEditions?: unknown[] | null
}) {
  const { t } = useSiteI18n(lng)
  const portal = useQuery({
    queryKey: ["site-tournament-portal", tournamentId],
    queryFn: () => getSiteTournamentPortal(tournamentId),
  })

  if (portal.isLoading && !portal.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const page =
    findPortalSystemPage(portal.data as EditionPortalDto | undefined, "home")
    ?? defaultTournamentHomePage()

  const fallback = (
    <TournamentEditionGrid
      lng={lng}
      tournamentId={tournamentId}
      initialTournament={initialTournament}
      initialEditions={initialEditions}
      showHero
    />
  )

  const hasEditionGrid = JSON.stringify(page.blocks).includes("module_edition_grid")
  if (!page.published || !hasEditionGrid) return fallback

  const portalDoc = portal.data as EditionPortalDto | undefined

  return (
    <PortalPageRenderer
      page={page}
      components={portalDoc?.components}
      t={t}
      renderModule={(ctx) =>
        renderPortalModule(ctx, {
          mode: "public",
          lng,
          tournamentId,
          editionId: "",
          systemKey: "home",
          initialTournament,
          initialEditions,
          overrides: {
            module_edition_grid: (
              <TournamentEditionGrid
                lng={lng}
                tournamentId={tournamentId}
                initialTournament={initialTournament}
                initialEditions={initialEditions}
                showHero={false}
              />
            ),
          },
        })
      }
    />
  )
}
