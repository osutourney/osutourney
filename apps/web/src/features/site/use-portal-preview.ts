"use client"

import { useSearchParams } from "next/navigation"
import { useMemo } from "react"
import { isPreviewQueryParam } from "@/lib/portal-preview"

export function usePortalPreview() {
  const search = useSearchParams()
  return useMemo(
    () => isPreviewQueryParam(search.get("preview")),
    [search],
  )
}
