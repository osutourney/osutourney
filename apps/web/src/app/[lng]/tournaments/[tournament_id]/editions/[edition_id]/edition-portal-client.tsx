"use client"

import { PortalPageRenderer } from "@osutourney/portal"
import type { EditionPortalDto } from "@osutourney/contracts"
import { PortalDataProvider } from "@/features/portal-data/portal-data-provider"
import {
  EmptyState,
  LoadingState,
  Stack,
} from "@osutourney/ui"
import { Suspense } from "react"
import {
  findPortalSystemPage,
  renderPortalModule,
} from "@/features/portal-editor/portal-module-registry"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import { usePortalEmbeds } from "@/features/site/use-portal-embeds"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { editionModules, hiddenPortalBlockTypes } from "@/lib/edition-portal-theme"
import { portalNavPages } from "@/lib/portal-nav"
import "@/components/shells/portal-modules.css"

function EditionPortalClientInner({
  lng,
  tournamentId,
  editionId,
  initialEdition,
  initialBundle,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
  initialBundle?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const edition = useEditionPortalData(editionId, initialEdition)
  const modules = editionModules(edition.data ?? {})
  const { embeds, isLoading: embedsLoading } = usePortalEmbeds({
    editionId,
    tournamentId,
    lng,
    modules,
    preview: edition.preview,
    matchLabel: t("common.match"),
    initialBundle,
  })

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("edition.loadingPortal")}</LoadingState>
  }
  if (edition.isError && !edition.data) {
    return (
      <EmptyState title={t("edition.failedEdition")} description={t("edition.tryLater")} />
    )
  }

  const portal = (edition.data?.portal ?? { pages: [] }) as EditionPortalDto
  const pages = portalNavPages(portal, modules, edition.preview)
  const home =
    findPortalSystemPage({ ...portal, pages }, "home") ??
    pages.find((p) => p.slug === "home") ??
    pages.slice().sort((a, b) => a.order - b.order)[0]

  const hiddenBlockTypes = hiddenPortalBlockTypes(modules)

  return (
    <Stack spacing="loose">
      {embedsLoading ? <LoadingState>{t("edition.loadingSchedule")}</LoadingState> : null}
      {home ? (
        <PortalDataProvider
          editionId={editionId}
          tournamentId={tournamentId}
          lng={lng}
          preview={edition.preview}
          initialBundle={initialBundle}
        >
          <PortalPageRenderer
            page={home}
            embeds={embeds}
            hiddenBlockTypes={hiddenBlockTypes}
            components={portal.components}
            t={t}
            renderModule={(ctx) =>
              renderPortalModule(ctx, {
                lng,
                tournamentId,
                editionId,
                systemKey: "home",
                preview: edition.preview,
                initialEdition: edition.data,
              })
            }
          />
        </PortalDataProvider>
      ) : (
        <EmptyState
          title={
            edition.preview ? t("edition.noPortalPagesPreview") : t("edition.noPortalPages")
          }
        />
      )}
    </Stack>
  )
}

export function EditionPortalClient(props: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
  initialBundle?: Record<string, unknown> | null
}) {
  return (
    <Suspense fallback={<LoadingState />}>
      <EditionPortalClientInner {...props} />
    </Suspense>
  )
}
