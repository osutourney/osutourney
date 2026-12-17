"use client"

import { EmptyState, LoadingState } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { getRevealPresent } from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { RevealPresentView } from "@/components/reveal-present-view"

function normalizeReveal(payload: Record<string, unknown>) {
  const reveal =
    payload.slides || payload.kind || payload.name
      ? payload
      : ((payload.reveal as Record<string, unknown> | undefined) ?? payload)

  return {
    id: String(reveal.id ?? ""),
    name: reveal.name ? String(reveal.name) : undefined,
    kind: reveal.kind ? String(reveal.kind) : undefined,
    editionName: reveal.editionName
      ? String(reveal.editionName)
      : reveal.edition_name
        ? String(reveal.edition_name)
        : undefined,
    theme:
      reveal.theme && typeof reveal.theme === "object"
        ? (reveal.theme as Record<string, unknown>)
        : undefined,
    slides: Array.isArray(reveal.slides)
      ? (reveal.slides as Array<{
          id?: string
          order?: number
          templateId?: string
          content?: {
            title?: string
            subtitle?: string
            mediaUrl?: string
            snapshot?: Record<string, unknown>
          }
        }>)
      : [],
  }
}

export function RevealPresentClient({
  token,
  initial,
}: {
  token: string
  initial?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n()
  const query = useQuery({
    queryKey: ["reveal-present", token],
    queryFn: () => getRevealPresent(token),
    initialData: initial ?? undefined,
  })

  if (query.isLoading && !query.data) {
    return <LoadingState>{t("reveals.loading")}</LoadingState>
  }
  if (query.error || !query.data) {
    return (
      <EmptyState
        title={t("reveals.invalid")}
        description={t("reveals.invalidHint")}
      />
    )
  }

  return <RevealPresentView reveal={normalizeReveal(query.data as Record<string, unknown>)} />
}
