"use client"

import { useQuery } from "@tanstack/react-query"
import { getEdition } from "@/features/dashboard/api"
import { getSiteEdition } from "@/features/site/api"
import { usePortalPreview } from "@/features/site/use-portal-preview"

/** Public edition fetch; when `?preview=1`, uses dashboard includeDrafts (auth cookies). */
export function useEditionPortalData(
  editionId: string,
  initialEdition?: Record<string, unknown> | null,
) {
  const preview = usePortalPreview()
  const query = useQuery({
    queryKey: ["site-edition", editionId, preview ? "preview" : "public"],
    queryFn: () =>
      preview ? getEdition(editionId, true) : getSiteEdition(editionId),
    initialData: preview ? undefined : (initialEdition ?? undefined),
    retry: preview ? 1 : 3,
  })
  return { ...query, preview }
}
