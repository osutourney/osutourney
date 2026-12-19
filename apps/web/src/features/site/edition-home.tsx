"use client"

import { EmptyState, Heading, LoadingState, Stack, Text } from "@osutourney/ui"
import { Suspense } from "react"
import { editionCardArt } from "@/components/edition-summary-card"
import { LiveScoreStrip } from "@/components/site/live-score-strip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EditionMvpModule, EditionOverviewModule } from "@/features/site/edition-home-modules"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import { editionModules, isPortalRouteEnabled } from "@/lib/edition-portal-theme"
import "./edition-home.css"

function EditionHomeInner({
  lng,
  tournamentId,
  editionId,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const edition = useEditionPortalData(editionId, initialEdition)
  const data = edition.data ?? null

  if (edition.isLoading && !data) return <LoadingState>{t("edition.loadingPortal")}</LoadingState>
  if (!data) return <EmptyState title={t("edition.failedEdition")} description={t("edition.tryLater")} />

  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const art = editionCardArt(data)
  const modules = editionModules(data)
  const description = typeof data.description === "string" ? data.description : ""

  return (
    <Stack spacing="loose">
      <section className="edition-home__hero">
        {art ? <img src={art} alt="" className="edition-home__hero-art" /> : null}
        <div className="edition-home__hero-veil" aria-hidden />
        <div className="edition-home__hero-body">
          <Heading level={1}>{String(data.name ?? "")}</Heading>
          {description ? <Text muted>{description}</Text> : null}
        </div>
      </section>
      <EditionOverviewModule
        lng={lng}
        tournamentId={tournamentId}
        editionId={editionId}
        edition={data}
        preview={edition.preview}
      />
      <LiveScoreStrip lng={lng} editionId={editionId} baseHref={base} />
      {isPortalRouteEnabled("stats", modules) ? (
        <EditionMvpModule lng={lng} editionId={editionId} base={base} preview={edition.preview} />
      ) : null}
    </Stack>
  )
}

/** Static edition home. A published BBCode sheet for the `home` view replaces it (see `SiteView`). */
export function EditionHome(props: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  return (
    <Suspense fallback={<LoadingState />}>
      <EditionHomeInner {...props} />
    </Suspense>
  )
}
