"use client"

import { PortalPageRenderer } from "@osutourney/portal"
import { PortalDataProvider } from "@/features/portal-data/portal-data-provider"
import type { EditionPortalDto, PortalPageDto } from "@osutourney/contracts"
import { EmptyState, Heading, LoadingState, Text } from "@osutourney/ui"
import { Suspense } from "react"
import { useParams } from "next/navigation"
import { renderPortalModule } from "@/features/portal-editor/portal-module-registry"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import { usePortalEmbeds } from "@/features/site/use-portal-embeds"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  editionModules,
  hiddenPortalBlockTypes,
} from "@/lib/edition-portal-theme"

function PortalSlugClientInner({
  lng,
  editionId,
  slug,
  initialEdition,
  initialPage,
  initialBundle,
}: {
  lng?: string
  editionId: string
  slug: string
  initialEdition?: Record<string, unknown> | null
  initialPage?: PortalPageDto | null
  initialBundle?: Record<string, unknown> | null
}) {
  const params = useParams<{ tournament_id?: string }>()
  const tournamentId = String(params.tournament_id ?? "")
  const { t } = useSiteI18n(lng)
  const edition = useEditionPortalData(editionId, initialEdition)
  const modules = editionModules(edition.data ?? {})
  const { embeds, isLoading: embedsLoading } = usePortalEmbeds({
    editionId,
    tournamentId,
    lng: lng ?? "es",
    modules,
    preview: edition.preview,
    matchLabel: t("common.match"),
    initialBundle,
  })

  if (edition.isLoading && !edition.data) return <Text muted>{t("edition.loadingPortal")}</Text>

  const portal = (edition.data?.portal ?? { pages: [] }) as EditionPortalDto
  const fromPortal = (portal.pages ?? []).find((p) => p.slug === slug) ?? null
  const page =
    edition.preview
      ? (fromPortal ?? initialPage ?? null)
      : (initialPage?.published
          ? initialPage
          : fromPortal?.published
            ? fromPortal
            : null)

  if (!page) {
    return (
      <EmptyState
        title={t("edition.pageNotFound")}
        description={
          edition.preview ? t("edition.draftPreviewBanner") : undefined
        }
      />
    )
  }

  const hiddenBlockTypes = hiddenPortalBlockTypes(modules)

  return (
    <>
      {edition.preview && !page.published ? (
        <Heading level={3}>{page.title} · draft</Heading>
      ) : null}
      {embedsLoading ? <LoadingState>{t("edition.loadingSchedule")}</LoadingState> : null}
      <PortalDataProvider
        editionId={editionId}
        tournamentId={tournamentId}
        lng={lng ?? "es"}
        preview={edition.preview}
        initialBundle={initialBundle}
      >
        <PortalPageRenderer
          page={page}
          embeds={embeds}
          hiddenBlockTypes={hiddenBlockTypes}
          components={portal.components}
          t={t}
          renderModule={(ctx) =>
            renderPortalModule(ctx, {
              lng: lng ?? "es",
              tournamentId,
              editionId,
              preview: edition.preview,
              initialEdition: edition.data,
            })
          }
        />
      </PortalDataProvider>
    </>
  )
}

export function PortalSlugClient(props: {
  lng?: string
  editionId: string
  slug: string
  initialEdition?: Record<string, unknown> | null
  initialPage?: PortalPageDto | null
  initialBundle?: Record<string, unknown> | null
}) {
  return (
    <Suspense fallback={<LoadingState />}>
      <PortalSlugClientInner {...props} />
    </Suspense>
  )
}
